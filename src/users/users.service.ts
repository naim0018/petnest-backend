import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Role } from 'prisma/generated/prisma/enums';
import { createPaginatedResponse } from 'src/common/dto/pagination.dto';
import type { AuthenticatedUser } from 'src/common/guards/jwt-auth.guard';
import { MediaService } from 'src/media/media.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateUserRoleDto } from './dto/update-role.dto';
import { UserQueryDto } from './dto/user-query.dto';

const userSafeSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  isBanned: true,
  bannedAt: true,
  bannedReason: true,
  interestedSpeciesId: true,
  interestedBreedId: true,
  interestedSpecies: { select: { id: true, name: true, image: true } },
  interestedBreed: { select: { id: true, name: true, image: true } },
  profile: true,
  createdAt: true,
  updatedAt: true,
};

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mediaService: MediaService,
    private readonly notificationsService: NotificationsService,
  ) {}

  // 1. Get Logged-in User Profile
  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: userSafeSelect,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  // 2. Update Profile & Pet Preferences
  async updateMe(userId: string, dto: UpdateProfileDto) {
    const {
      name,
      phone,
      interestedSpeciesId,
      interestedBreedId,
      bio,
      specialization,
      avatar,
      address,
      city,
      country,
      zipCode,
    } = dto;

    // Determine target species and breed IDs to validate foreign keys & relationships
    const targetSpeciesId =
      interestedSpeciesId !== undefined ? interestedSpeciesId : undefined;
    const targetBreedId =
      interestedBreedId !== undefined ? interestedBreedId : undefined;

    let finalSpeciesId = targetSpeciesId;
    let finalBreedId = targetBreedId;

    // If only one was provided, we may need the other from the current user
    if (targetSpeciesId !== undefined || targetBreedId !== undefined) {
      const currentUser = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { interestedSpeciesId: true, interestedBreedId: true },
      });

      if (!currentUser) {
        throw new NotFoundException('User not found');
      }

      if (finalSpeciesId === undefined) {
        finalSpeciesId = currentUser.interestedSpeciesId ?? undefined;
      }
      if (finalBreedId === undefined) {
        finalBreedId = currentUser.interestedBreedId ?? undefined;
      }
    }

    if (targetSpeciesId) {
      const speciesExists = await this.prisma.petSpecies.findUnique({
        where: { id: targetSpeciesId },
      });
      if (!speciesExists) {
        throw new BadRequestException(
          'Selected interested species does not exist',
        );
      }
    }

    if (targetBreedId) {
      const breedExists = await this.prisma.petBreed.findUnique({
        where: { id: targetBreedId },
      });
      if (!breedExists) {
        throw new BadRequestException(
          'Selected interested breed does not exist',
        );
      }

      if (finalSpeciesId && breedExists.speciesId !== finalSpeciesId) {
        throw new BadRequestException(
          'Selected breed does not belong to the selected species',
        );
      }
    }

    // If avatar is being changed or removed, delete previous R2 avatar
    if (avatar !== undefined) {
      const existingProfile = await this.prisma.profile.findUnique({
        where: { userId },
        select: { avatar: true },
      });
      if (existingProfile?.avatar && existingProfile.avatar !== avatar) {
        await this.mediaService.deletePreviousAvatarByUrl(
          existingProfile.avatar,
        );
      }
    }

    const profileData = {
      ...(bio !== undefined && { bio }),
      ...(specialization !== undefined && { specialization }),
      ...(avatar !== undefined && { avatar }),
      ...(address !== undefined && { address }),
      ...(city !== undefined && { city }),
      ...(country !== undefined && { country }),
      ...(zipCode !== undefined && { zipCode }),
    };

    return this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(name && { name }),
        ...(phone !== undefined && { phone }),
        ...(interestedSpeciesId !== undefined && { interestedSpeciesId }),
        ...(interestedBreedId !== undefined && { interestedBreedId }),
        profile: {
          upsert: {
            create: {
              city: city || 'Unknown',
              country: country || 'Unknown',
              ...profileData,
            },
            update: profileData,
          },
        },
      },
      select: userSafeSelect,
    });
  }

  // 3. Change Password
  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    currentSessionId?: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, password: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!user.password) {
      throw new BadRequestException(
        'Account was registered via Google Sign-In and has no password set.',
      );
    }

    const isMatch = await bcrypt.compare(dto.currentPassword, user.password);
    if (!isMatch) {
      throw new BadRequestException('Current password does not match');
    }

    const saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS) || 10;
    const hashedPassword = await bcrypt.hash(dto.newPassword, saltRounds);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          password: hashedPassword,
          resetPasswordToken: null,
          resetPasswordExpires: null,
        },
      }),
      this.prisma.session.updateMany({
        where: {
          userId,
          revokedAt: null,
          ...(currentSessionId ? { id: { not: currentSessionId } } : {}),
        },
        data: { revokedAt: new Date() },
      }),
    ]);

    return {
      message:
        'Password updated successfully. Other sessions have been logged out.',
    };
  }

  // 4. Admin: Find All Users (Multi-field Search, Role Filter, Column Sorting & Pagination)
  async findAll(query: UserQueryDto) {
    const {
      page = 1,
      limit = 10,
      search,
      role,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = query;

    const skip = (page - 1) * limit;
    const where: any = {};

    // Filter by Role
    if (role) {
      where.role = role;
    }

    // Multi-field search
    if (search && search.trim() !== '') {
      const trimmedSearch = search.trim();
      where.OR = [
        { name: { contains: trimmedSearch, mode: 'insensitive' } },
        { email: { contains: trimmedSearch, mode: 'insensitive' } },
        { phone: { contains: trimmedSearch, mode: 'insensitive' } },
        {
          profile: {
            city: { contains: trimmedSearch, mode: 'insensitive' },
          },
        },
      ];
    }

    // Dynamic Column Sorting (handles direct User columns + related Profile columns)
    const orderBy: any = {};
    if (sortBy === 'city' || sortBy === 'country') {
      orderBy.profile = { [sortBy]: sortOrder };
    } else if (sortBy) {
      orderBy[sortBy] = sortOrder;
    }

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: userSafeSelect,
        skip,
        take: limit,
        orderBy,
      }),
      this.prisma.user.count({ where }),
    ]);

    return createPaginatedResponse(
      users,
      total,
      page,
      limit,
      sortBy,
      sortOrder,
    );
  }

  // 5. Admin: Find User by ID
  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: userSafeSelect,
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    return user;
  }

  // 6. Admin: Assign or Update User Role (e.g. granting AUTHOR or VET access for Guides)
  async updateRole(
    id: string,
    dto: UpdateUserRoleDto,
    requester: AuthenticatedUser,
  ) {
    if (id === requester.userId) {
      throw new BadRequestException('You cannot modify your own role');
    }

    const targetUser = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true },
    });

    if (!targetUser) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    const privilegedRoles = new Set<string>([Role.ADMIN, Role.SUPERADMIN]);

    // Only SUPERADMIN may promote to ADMIN/SUPERADMIN or alter an existing ADMIN/SUPERADMIN
    if (
      requester.role !== Role.SUPERADMIN &&
      (privilegedRoles.has(targetUser.role) || privilegedRoles.has(dto.role))
    ) {
      throw new ForbiddenException(
        'Only SUPERADMIN can grant or modify ADMIN / SUPERADMIN roles',
      );
    }

    return this.prisma.user.update({
      where: { id },
      data: { role: dto.role },
      select: userSafeSelect,
    });
  }

  // 7. Superadmin: Delete User
  async remove(id: string, currentUserId: string) {
    if (id === currentUserId) {
      throw new BadRequestException('You cannot delete your own account');
    }

    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        _count: { select: { authoredGuides: true } },
        profile: { select: { avatar: true } },
      },
    });
    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    if (user._count.authoredGuides > 0) {
      throw new BadRequestException(
        `Cannot delete user because they have authored ${user._count.authoredGuides} guide(s). Reassign or remove their guides first.`,
      );
    }

    if (user.profile?.avatar) {
      await this.mediaService.deletePreviousAvatarByUrl(user.profile.avatar);
    }

    await this.prisma.user.delete({ where: { id } });
    return { message: `User ${user.email} deleted successfully` };
  }

  // 8. Admin: Get platform user metrics and stats
  async getStats() {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const [
      totalUsers,
      newThisMonth,
      verifiedSellersVets,
      activeStaff,
      bannedUsers,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({
        where: { createdAt: { gte: startOfMonth } },
      }),
      this.prisma.user.count({
        where: { role: { in: [Role.VET, Role.AUTHOR] } },
      }),
      this.prisma.user.count({
        where: { role: { in: [Role.ADMIN, Role.SUPERADMIN] } },
      }),
      this.prisma.user.count({
        where: { isBanned: true },
      }),
    ]);

    return {
      totalUsers,
      newThisMonth,
      verifiedSellersVets,
      activeStaff,
      bannedUsers,
    };
  }

  // 9. Admin: Ban or Unban User
  async toggleBan(
    id: string,
    isBanned: boolean,
    reason: string | undefined,
    requester: AuthenticatedUser,
  ) {
    if (id === requester.userId) {
      throw new BadRequestException('You cannot ban or suspend your own account');
    }

    const targetUser = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, isBanned: true, email: true },
    });

    if (!targetUser) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    if (targetUser.role === Role.SUPERADMIN) {
      throw new ForbiddenException('SUPERADMIN accounts cannot be banned or suspended');
    }

    if (requester.role !== Role.SUPERADMIN && targetUser.role === Role.ADMIN) {
      throw new ForbiddenException('Only SUPERADMIN can ban or suspend an ADMIN account');
    }

    const updatedUser = await this.prisma.user.update({
      where: { id },
      data: {
        isBanned,
        bannedAt: isBanned ? new Date() : null,
        bannedReason: isBanned
          ? reason?.trim() || 'Account suspended by administrator'
          : null,
      },
      select: userSafeSelect,
    });

    // Revoke all existing sessions immediately if user was banned
    if (isBanned) {
      await this.prisma.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    // Dispatch real-time account suspension/restoration notification
    await this.notificationsService.notifyAccountSuspension(
      id,
      updatedUser.bannedReason,
      isBanned,
    );

    return updatedUser;
  }

  async getMyActivity(userId: string) {
    const [bookmarksCount, likesCount, commentsCount, bookmarks, likes, comments] =
      await Promise.all([
        this.prisma.guideBookmark.count({ where: { userId } }),
        this.prisma.guideLike.count({ where: { userId } }),
        this.prisma.guideComment.count({ where: { userId } }),
        this.prisma.guideBookmark.findMany({
          where: { userId },
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: { guide: { select: { title: true, slug: true } } },
        }),
        this.prisma.guideLike.findMany({
          where: { userId },
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: { guide: { select: { title: true, slug: true } } },
        }),
        this.prisma.guideComment.findMany({
          where: { userId },
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: { guide: { select: { title: true, slug: true } } },
        }),
      ]);

    const items = [
      ...bookmarks.map((b) => ({
        id: `bookmark-${b.id}`,
        type: 'BOOKMARK' as const,
        action: 'Bookmarked guide',
        target: b.guide.title,
        href: `/guides/${b.guide.slug}`,
        createdAt: b.createdAt,
      })),
      ...likes.map((l) => ({
        id: `like-${l.id}`,
        type: 'LIKE' as const,
        action: 'Liked guide',
        target: l.guide.title,
        href: `/guides/${l.guide.slug}`,
        createdAt: l.createdAt,
      })),
      ...comments.map((c) => ({
        id: `comment-${c.id}`,
        type: 'COMMENT' as const,
        action: 'Commented on guide',
        target: c.guide.title,
        href: `/guides/${c.guide.slug}`,
        createdAt: c.createdAt,
      })),
    ]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 20);

    return {
      stats: {
        bookmarksCount,
        likesCount,
        commentsCount,
        totalInteractions: bookmarksCount + likesCount + commentsCount,
      },
      items,
    };
  }
}
