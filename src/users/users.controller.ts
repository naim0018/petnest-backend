import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from 'src/common/decorators/current-user.decerator';
import { Roles } from 'src/common/decorators/roles.decoretors';
import type { AuthenticatedUser } from 'src/common/guards/jwt-auth.guard';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RoleGuard } from 'src/common/guards/role.guard';
import { ChangePasswordDto } from './dto/change-password.dto';
import { BanUserDto } from './dto/ban-user.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateUserRoleDto } from './dto/update-role.dto';
import { UserQueryDto } from './dto/user-query.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RoleGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // 1. Get logged-in user profile
  @Get('me')
  @ApiOperation({ summary: 'Get current logged-in user profile' })
  async getMe(@CurrentUser('userId') userId: string) {
    return this.usersService.getMe(userId);
  }

  // 2. Update logged-in user profile
  @Patch('me')
  @ApiOperation({ summary: 'Update profile and pet preferences' })
  async updateMe(
    @CurrentUser('userId') userId: string,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateMe(userId, dto);
  }

  // 3. Change password
  @Patch('change-password')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change user password' })
  async changePassword(
    @CurrentUser('userId') userId: string,
    @CurrentUser('sessionId') sessionId: string,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.usersService.changePassword(userId, dto, sessionId);
  }

  // 4. Admin: Get all users
  @Get()
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({ summary: 'Admin: Get list of all users' })
  async findAll(@Query() query: UserQueryDto) {
    return this.usersService.findAll(query);
  }

  // 4.1 Admin: Get user stats and counts
  @Get('stats')
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({ summary: 'Admin: Get overall platform user statistics' })
  async getStats() {
    return this.usersService.getStats();
  }

  // 5. Admin: Get user by ID
  @Get(':id')
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({ summary: 'Admin: Get user details by ID' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.findOne(id);
  }

  // 5.1 Admin: Ban or Unban user
  @Patch(':id/ban')
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({ summary: 'Admin: Ban or unban user and revoke sessions' })
  async toggleBan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BanUserDto,
    @CurrentUser() requester: AuthenticatedUser,
  ) {
    return this.usersService.toggleBan(id, dto.isBanned, dto.reason, requester);
  }

  // 6. Admin: Assign user role (e.g. AUTHOR, VET, ADMIN)
  @Patch(':id/role')
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({
    summary: 'Admin: Assign editorial or admin role (AUTHOR, VET, ADMIN, etc.)',
  })
  async updateRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserRoleDto,
    @CurrentUser() requester: AuthenticatedUser,
  ) {
    return this.usersService.updateRole(id, dto, requester);
  }

  // 7. Superadmin: Delete user
  @Delete(':id')
  @Roles('SUPERADMIN')
  @ApiOperation({ summary: 'Superadmin: Delete user by ID' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('userId') currentUserId: string,
  ) {
    return this.usersService.remove(id, currentUserId);
  }

  @Get('me/activity')
  @ApiOperation({ summary: 'Get authenticated user recent activity' })
  async getMyActivity(@CurrentUser('userId') userId: string) {
    return this.usersService.getMyActivity(userId);
  }
}
