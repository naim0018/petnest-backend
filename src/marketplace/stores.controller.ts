import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from 'src/common/decorators/roles.decoretors';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RoleGuard } from 'src/common/guards/role.guard';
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
import { StoresService } from './stores.service';

@ApiTags('Marketplace Stores')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('marketplace/stores')
export class StoresController {
  constructor(private readonly service: StoresService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user store' })
  getMyStore(@Req() req: any) {
    return this.service.getMyStore(req.user.userId);
  }

  @Get('me/overview')
  @ApiOperation({ summary: 'Get authenticated user store overview stats, listings, and recent orders' })
  getMyStoreOverview(@Req() req: any) {
    return this.service.getMyStoreOverview(req.user.userId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new store application' })
  createStore(@Req() req: any, @Body() dto: CreateStoreDto) {
    return this.service.createStore(req.user.userId, dto);
  }

  @Patch('me/resubmit')
  @ApiOperation({ summary: 'Resubmit a rejected store application' })
  resubmitStore(@Req() req: any, @Body() dto: CreateStoreDto) {
    return this.service.resubmitStore(req.user.userId, dto);
  }

  @Patch('me/changes')
  @ApiOperation({ summary: 'Seller: Submit store edits for admin verification before going live' })
  submitStoreChanges(@Req() req: any, @Body() dto: CreateStoreDto) {
    return this.service.submitStoreChanges(req.user.userId, dto);
  }

  @Patch('me/listings/:type/:id/resubmit')
  @ApiOperation({ summary: 'Seller: Edit and resubmit a rejected listing for admin review' })
  resubmitListing(
    @Req() req: any,
    @Param('type') type: string,
    @Param('id') id: string,
    @Body() dto: ResubmitListingDto,
  ) {
    return this.service.resubmitListing(req.user.userId, type, id, dto);
  }

  @Get('me/orders')
  @ApiOperation({ summary: 'Get orders for authenticated user store' })
  getMyStoreOrders(@Req() req: any) {
    return this.service.getMyStoreOrders(req.user.userId);
  }

  @Patch('me/orders/:id/status')
  @ApiOperation({ summary: 'Update order status for store item' })
  updateStoreOrderStatus(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    return this.service.updateStoreOrderStatus(req.user.userId, id, dto);
  }

  @Patch('me/verification')
  @ApiOperation({ summary: 'Seller: Submit NID & TIN documents for manual verification badge' })
  submitStoreVerification(
    @Req() req: any,
    @Body() dto: SubmitStoreVerificationDto,
  ) {
    return this.service.submitStoreVerification(req.user.userId, dto);
  }

  // ==================== ADMIN ENDPOINTS ====================

  @Get()
  @UseGuards(RoleGuard)
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({ summary: 'Admin: List all user stores with stats' })
  getAllStores() {
    return this.service.getAllStores();
  }

  @Post('admin')
  @UseGuards(RoleGuard)
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({ summary: 'Admin: Create an auto-approved partner store' })
  adminCreateStore(@Req() req: any, @Body() dto: AdminCreateStoreDto) {
    return this.service.adminCreateStore(req.user.userId, dto);
  }

  @Get(':id')
  @UseGuards(RoleGuard)
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({ summary: 'Admin: Get store details by ID' })
  getStoreById(@Param('id') id: string) {
    return this.service.getStoreById(id);
  }

  @Patch(':id/status')
  @UseGuards(RoleGuard)
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({ summary: 'Admin: Approve or reject a store application' })
  updateStoreStatus(
    @Param('id') id: string,
    @Body() dto: AdminUpdateStoreStatusDto,
  ) {
    return this.service.updateStoreStatus(id, dto);
  }

  @Patch(':id/verification')
  @UseGuards(RoleGuard)
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({ summary: 'Admin: Manually verify or reject seller NID & TIN documents' })
  updateStoreVerification(
    @Param('id') id: string,
    @Body() dto: AdminUpdateStoreVerificationDto,
  ) {
    return this.service.updateStoreVerification(id, dto);
  }

  @Patch(':id/changes')
  @UseGuards(RoleGuard)
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({ summary: 'Admin: Approve or reject pending store edits' })
  reviewStoreChanges(
    @Param('id') id: string,
    @Body() dto: AdminReviewPendingChangesDto,
  ) {
    return this.service.reviewStoreChanges(id, dto);
  }
}
