import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from 'src/common/decorators/roles.decoretors';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RoleGuard } from 'src/common/guards/role.guard';
import { UpdateStatusDto } from './dto/status-update.dto';
import { MarketplaceService } from './marketplace.service';

@ApiTags('Marketplace')
@Controller('marketplace')
export class MarketplaceController {
  constructor(private readonly service: MarketplaceService) {}

  @Get('listings')
  @ApiOperation({ summary: 'Public unified marketplace listings with filtering & pagination' })
  getPublicListings(
    @Query('domain') domain?: string,
    @Query('species') species?: string,
    @Query('breed') breed?: string,
    @Query('location') location?: string,
    @Query('minPrice') minPrice?: number,
    @Query('maxPrice') maxPrice?: number,
    @Query('search') search?: string,
    @Query('sortBy') sortBy?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.service.getPublicListings({
      domain,
      species,
      breed,
      location,
      minPrice,
      maxPrice,
      search,
      sortBy,
      page,
      limit,
    });
  }

  @Get('listings/:id')
  @ApiOperation({ summary: 'Public single marketplace listing detail by ID' })
  getPublicListingById(
    @Param('id') id: string,
    @Query('domain') domain?: string,
  ) {
    return this.service.getPublicListingById(id, domain);
  }

  @Get('admin/overview')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({ summary: 'Get aggregated marketplace statistics & recent items' })
  getOverview() {
    return this.service.getOverview();
  }

  @Get('admin/stats')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({ summary: 'Get marketplace listing stats cards metrics' })
  getListingStats() {
    return this.service.getListingStats();
  }

  @Get('admin/listings')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({ summary: 'Get unified paginated marketplace listings across all 5 domains' })
  getAdminListings(
    @Query('domain') domain?: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.service.getAdminListings({ domain, search, status, page, limit });
  }

  @Get('admin/listings/:type/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({ summary: 'Get full listing detail for admin review' })
  getAdminListingById(@Param('type') type: string, @Param('id') id: string) {
    return this.service.getAdminListingById(type, id);
  }

  @Patch(':type/:id/status')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({ summary: 'Quick toggle status of any listing' })
  updateStatus(
    @Param('type') type: string,
    @Param('id') id: string,
    @Body() dto: UpdateStatusDto,
  ) {
    return this.service.updateStatus(type, id, dto.status, dto.rejectionReason);
  }
}
