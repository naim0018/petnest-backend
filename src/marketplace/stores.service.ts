import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ListingStatus } from 'prisma/generated/prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { ResubmitListingDto } from './dto/status-update.dto';
import {
  AdminCreateStoreDto,
  AdminReviewPendingChangesDto,
  AdminUpdateStoreStatusDto,
  AdminUpdateStoreVerificationDto,
  CreateStoreDto,
  SubmitStoreVerificationDto,
  UpdateOrderStatusDto,
} from './dto/store.dto';

@Injectable()
export class StoresService {
  constructor(private readonly prisma: PrismaService) {}

  private toSlug(name: string): string {
    return (
      name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-') +
      '-' +
      Math.random().toString(36).substring(2, 6)
    );
  }

  async getMyStore(userId: string) {
    return this.prisma.store.findUnique({
      where: { userId },
    });
  }

  async getMyStoreOverview(userId: string) {
    const store = await this.prisma.store.findUnique({
      where: { userId },
    });
    if (!store || store.status !== 'APPROVED') {
      return null;
    }

    const commonSelect = {
      id: true,
      title: true,
      description: true,
      price: true,
      salePrice: true,
      status: true,
      rejectionReason: true,
      thumbnailImage: true,
      createdAt: true,
    };

    const [
      livePets,
      petFood,
      accessories,
      books,
      medicine,
      allOrders,
    ] = await Promise.all([
      this.prisma.livePetListing.findMany({
        where: { createdById: userId },
        select: commonSelect,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.petFoodListing.findMany({
        where: { createdById: userId },
        select: commonSelect,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.petAccessoryListing.findMany({
        where: { createdById: userId },
        select: commonSelect,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.petBookListing.findMany({
        where: { createdById: userId },
        select: commonSelect,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.petMedicineListing.findMany({
        where: { createdById: userId },
        select: commonSelect,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.storeOrder.findMany({
        where: { storeId: store.id },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const listings = [
      ...livePets.map((i) => ({ ...i, domain: 'LIVE_PET' })),
      ...petFood.map((i) => ({ ...i, domain: 'PET_FOOD' })),
      ...accessories.map((i) => ({ ...i, domain: 'ACCESSORY' })),
      ...books.map((i) => ({ ...i, domain: 'BOOK' })),
      ...medicine.map((i) => ({ ...i, domain: 'MEDICINE' })),
    ].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    const activeListings = listings.filter((i) => i.status === 'ACTIVE').length;
    const pendingReview = listings.filter(
      (i) => i.status === 'PENDING_REVIEW' || i.status === 'RESUBMITTED',
    ).length;
    const totalRevenue = allOrders
      .filter((o) => o.status !== 'CANCELLED')
      .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

    return {
      store,
      stats: {
        activeListings,
        pendingReview,
        totalListings: listings.length,
        totalOrders: allOrders.length,
        totalRevenue,
      },
      listings,
      recentOrders: allOrders.slice(0, 10),
    };
  }

  async resubmitListing(
    userId: string,
    type: string,
    id: string,
    dto: ResubmitListingDto,
  ) {
    const delegateMap: Record<string, any> = {
      pets: this.prisma.livePetListing,
      'live-pets': this.prisma.livePetListing,
      live_pet: this.prisma.livePetListing,
      food: this.prisma.petFoodListing,
      'pet-food': this.prisma.petFoodListing,
      pet_food: this.prisma.petFoodListing,
      accessories: this.prisma.petAccessoryListing,
      accessory: this.prisma.petAccessoryListing,
      books: this.prisma.petBookListing,
      book: this.prisma.petBookListing,
      medicine: this.prisma.petMedicineListing,
    };

    const delegate = delegateMap[type.toLowerCase()];
    if (!delegate) {
      throw new BadRequestException(`Unknown marketplace domain: ${type}`);
    }

    const existing = await delegate.findUnique({ where: { id } });
    if (!existing || existing.createdById !== userId) {
      throw new NotFoundException('Listing not found for your store');
    }
    if (existing.status !== ListingStatus.REJECTED) {
      throw new BadRequestException('Only rejected listings can be resubmitted');
    }

    return delegate.update({
      where: { id },
      data: {
        ...(dto.title?.trim() ? { title: dto.title.trim() } : {}),
        ...(dto.price !== undefined ? { price: dto.price } : {}),
        ...(dto.description?.trim()
          ? { description: dto.description.trim() }
          : {}),
        status: ListingStatus.RESUBMITTED,
        rejectionReason: null,
      },
    });
  }

  async createStore(userId: string, dto: CreateStoreDto) {
    const existing = await this.prisma.store.findUnique({
      where: { userId },
    });
    if (existing) {
      throw new ConflictException('You already have a store application');
    }

    return this.prisma.store.create({
      data: {
        userId,
        name: dto.name.trim(),
        slug: this.toSlug(dto.name),
        description: dto.description.trim(),
        phone: dto.phone.trim(),
        address: dto.address.trim(),
        logo: dto.logo || null,
        status: 'PENDING',
      },
    });
  }

  async resubmitStore(userId: string, dto: CreateStoreDto) {
    const store = await this.prisma.store.findUnique({ where: { userId } });
    if (!store) {
      throw new NotFoundException('Store application not found');
    }
    if (store.status !== 'REJECTED') {
      throw new BadRequestException(
        'Only rejected store applications can be resubmitted',
      );
    }

    const trimmedName = dto.name.trim();
    const nameChanged = trimmedName !== store.name;

    return this.prisma.store.update({
      where: { id: store.id },
      data: {
        name: trimmedName,
        slug: nameChanged ? this.toSlug(trimmedName) : store.slug,
        description: dto.description.trim(),
        phone: dto.phone.trim(),
        address: dto.address.trim(),
        logo: dto.logo ? dto.logo : store.logo,
        status: 'RESUBMITTED',
        rejectionReason: null,
      },
    });
  }

  async getMyStoreOrders(userId: string) {
    const store = await this.prisma.store.findUnique({
      where: { userId },
    });
    if (!store) {
      return [];
    }
    if (store.status !== 'APPROVED') {
      throw new ForbiddenException('Your store must be approved to view orders');
    }

    return this.prisma.storeOrder.findMany({
      where: { storeId: store.id },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateStoreOrderStatus(
    userId: string,
    orderId: string,
    dto: UpdateOrderStatusDto,
  ) {
    const store = await this.prisma.store.findUnique({
      where: { userId },
    });
    if (!store || store.status !== 'APPROVED') {
      throw new ForbiddenException('Store not approved');
    }

    const order = await this.prisma.storeOrder.findUnique({
      where: { id: orderId },
    });
    if (!order || order.storeId !== store.id) {
      throw new NotFoundException('Order not found for your store');
    }
    if (!dto.status) {
      throw new BadRequestException('Invalid status');
    }

    return this.prisma.storeOrder.update({
      where: { id: orderId },
      data: { status: dto.status },
    });
  }

  // ==================== ADMIN ENDPOINTS ====================

  async getAllStores() {
    const stores = await this.prisma.store.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { orders: true },
        },
      },
    });

    const userIds = Array.from(new Set(stores.map((s) => s.userId)));
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: {
            id: true,
            name: true,
            email: true,
          },
        })
      : [];

    const userMap = new Map(users.map((u) => [u.id, u]));

    const items = stores.map((s) => {
      const owner = userMap.get(s.userId) ?? null;

      return {
        ...s,
        ordersCount: s._count.orders,
        owner: owner
          ? {
              id: owner.id,
              name: owner.name || owner.email,
              email: owner.email,
            }
          : null,
      };
    });

    const stats = {
      total: items.length,
      approved: items.filter((s) => s.status === 'APPROVED').length,
      pending: items.filter(
        (s) => s.status === 'PENDING' || s.status === 'RESUBMITTED',
      ).length,
      rejected: items.filter((s) => s.status === 'REJECTED').length,
      verified: items.filter((s) => s.verificationStatus === 'VERIFIED').length,
      pendingVerification: items.filter(
        (s) => s.verificationStatus === 'PENDING',
      ).length,
    };

    return { items, stats };
  }

  async getStoreById(id: string) {
    const store = await this.prisma.store.findUnique({
      where: { id },
      include: {
        _count: {
          select: { orders: true },
        },
        orders: {
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
      },
    });

    if (!store) {
      throw new NotFoundException('Store not found');
    }

    const owner = await this.prisma.user.findUnique({
      where: { id: store.userId },
      select: {
        id: true,
        name: true,
        email: true,
      },
    });

    return {
      ...store,
      ordersCount: store._count.orders,
      owner: owner
        ? {
            id: owner.id,
            name: owner.name || owner.email,
            email: owner.email,
          }
        : null,
    };
  }

  async updateStoreStatus(id: string, dto: AdminUpdateStoreStatusDto) {
    const store = await this.prisma.store.findUnique({ where: { id } });
    if (!store) {
      throw new NotFoundException('Store not found');
    }

    return this.prisma.store.update({
      where: { id },
      data: {
        status: dto.status,
        rejectionReason:
          dto.status === 'REJECTED'
            ? dto.rejectionReason?.trim() || 'Rejected by administrator'
            : null,
      },
    });
  }

  async adminCreateStore(adminUserId: string, dto: AdminCreateStoreDto) {
    const targetUserId = dto.userId?.trim() || adminUserId;

    const existing = await this.prisma.store.findUnique({
      where: { userId: targetUserId },
    });
    if (existing) {
      throw new ConflictException('Target user already has a store');
    }

    return this.prisma.store.create({
      data: {
        userId: targetUserId,
        name: dto.name.trim(),
        slug: this.toSlug(dto.name),
        description: dto.description.trim(),
        phone: dto.phone.trim(),
        address: dto.address.trim(),
        logo: dto.logo || null,
        status: 'APPROVED',
      },
    });
  }

  async submitStoreVerification(
    userId: string,
    dto: SubmitStoreVerificationDto,
  ) {
    const store = await this.prisma.store.findUnique({ where: { userId } });
    if (!store) {
      throw new NotFoundException('Store not found');
    }
    if (store.status !== 'APPROVED') {
      throw new ForbiddenException(
        'Your store must be approved before applying for a verification badge',
      );
    }

    return this.prisma.store.update({
      where: { id: store.id },
      data: {
        nidNumber: dto.nidNumber.trim(),
        nidFrontUrl: dto.nidFrontUrl.trim(),
        nidBackUrl: dto.nidBackUrl.trim(),
        tinNumber: dto.tinNumber.trim(),
        tinCertificateUrl: dto.tinCertificateUrl.trim(),
        verificationStatus: 'PENDING',
        verificationRejectionReason: null,
      },
    });
  }

  async updateStoreVerification(
    id: string,
    dto: AdminUpdateStoreVerificationDto,
  ) {
    const store = await this.prisma.store.findUnique({ where: { id } });
    if (!store) {
      throw new NotFoundException('Store not found');
    }

    const isVerified = dto.verificationStatus === 'VERIFIED';

    return this.prisma.store.update({
      where: { id },
      data: {
        verificationStatus: dto.verificationStatus,
        verifiedAt: isVerified ? new Date() : null,
        verificationRejectionReason: isVerified
          ? null
          : dto.rejectionReason?.trim() || 'Verification rejected by administrator',
      },
    });
  }

  async submitStoreChanges(userId: string, dto: CreateStoreDto) {
    const store = await this.prisma.store.findUnique({ where: { userId } });
    if (!store) {
      throw new NotFoundException('Store not found');
    }
    if (store.status !== 'APPROVED') {
      throw new ForbiddenException('Only approved stores can submit edits');
    }
    if (store.pendingChanges) {
      throw new ConflictException(
        'You already have pending store changes awaiting admin review',
      );
    }

    const pendingChanges = {
      name: dto.name.trim(),
      description: dto.description.trim(),
      phone: dto.phone.trim(),
      address: dto.address.trim(),
      logo: dto.logo ? dto.logo : store.logo,
      submittedAt: new Date().toISOString(),
    };

    return this.prisma.store.update({
      where: { id: store.id },
      data: {
        pendingChanges,
        pendingChangesRejectionReason: null,
      },
    });
  }

  async reviewStoreChanges(id: string, dto: AdminReviewPendingChangesDto) {
    const store = await this.prisma.store.findUnique({ where: { id } });
    if (!store) {
      throw new NotFoundException('Store not found');
    }
    if (!store.pendingChanges || typeof store.pendingChanges !== 'object') {
      throw new BadRequestException('No pending changes found for this store');
    }

    if (dto.decision === 'REJECT') {
      return this.prisma.store.update({
        where: { id },
        data: {
          pendingChanges: Prisma.DbNull,
          pendingChangesRejectionReason:
            dto.rejectionReason?.trim() ||
            'Requested store changes were rejected by administrator',
        },
      });
    }

    const changes = store.pendingChanges as Record<string, any>;
    const nextName =
      typeof changes.name === 'string' && changes.name.trim()
        ? changes.name.trim()
        : store.name;
    const nameChanged = nextName !== store.name;

    return this.prisma.store.update({
      where: { id },
      data: {
        name: nextName,
        slug: nameChanged ? this.toSlug(nextName) : store.slug,
        description:
          typeof changes.description === 'string'
            ? changes.description.trim()
            : store.description,
        phone:
          typeof changes.phone === 'string'
            ? changes.phone.trim()
            : store.phone,
        address:
          typeof changes.address === 'string'
            ? changes.address.trim()
            : store.address,
        logo:
          typeof changes.logo === 'string' && changes.logo.trim()
            ? changes.logo.trim()
            : store.logo,
        pendingChanges: Prisma.DbNull,
        pendingChangesRejectionReason: null,
      },
    });
  }
}
