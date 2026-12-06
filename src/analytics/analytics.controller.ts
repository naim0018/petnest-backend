import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from 'src/common/decorators/roles.decoretors';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RoleGuard } from 'src/common/guards/role.guard';
import { AnalyticsService } from './analytics.service';

@ApiTags('analytics')
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('live')
  @ApiOperation({ summary: 'Get live visitor count (active in last 5 minutes)' })
  async getLiveVisitors() {
    return this.analyticsService.getLiveVisitorCount();
  }

  @Post('ping')
  @ApiOperation({ summary: 'Heartbeat to refresh current visitor presence' })
  async pingVisitor() {
    return this.analyticsService.getLiveVisitorCount();
  }

  @Get('visitors')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles('ADMIN', 'SUPERADMIN')
  @ApiOperation({
    summary: 'Get site visitor metrics, geographic distribution & recent session logs',
  })
  async getVisitorAnalytics() {
    return this.analyticsService.getVisitorAnalytics();
  }
}
