import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SupportService } from './support.service';
import {
  CreateSupportTicketDto,
  ReplySupportTicketDto,
  UpdateSupportTicketDto,
} from './dto/support.dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RoleGuard } from 'src/common/guards/role.guard';
import { Roles } from 'src/common/decorators/roles.decoretors';
import {
  Role,
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from 'prisma/generated/prisma/client';

@Controller('support')
@UseGuards(JwtAuthGuard)
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Post('tickets')
  createTicket(@Req() req: any, @Body() dto: CreateSupportTicketDto) {
    return this.supportService.createTicket(req.user.id, dto);
  }

  @Get('tickets/my')
  getMyTickets(@Req() req: any, @Query('status') status?: TicketStatus) {
    return this.supportService.getMyTickets(req.user.id, status);
  }

  @Get('tickets/:id')
  getTicketById(@Req() req: any, @Param('id') id: string) {
    return this.supportService.getTicketById(id, req.user.id, req.user.role);
  }

  @Post('tickets/:id/messages')
  replyAsUser(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: ReplySupportTicketDto,
  ) {
    return this.supportService.replyAsUser(id, req.user.id, dto);
  }

  @Get('admin/stats')
  @UseGuards(RoleGuard)
  @Roles(Role.ADMIN, Role.SUPERADMIN)
  getAdminStats() {
    return this.supportService.getAdminStats();
  }

  @Get('admin/tickets')
  @UseGuards(RoleGuard)
  @Roles(Role.ADMIN, Role.SUPERADMIN)
  getAdminTickets(
    @Query('search') search?: string,
    @Query('status') status?: TicketStatus,
    @Query('priority') priority?: TicketPriority,
    @Query('category') category?: TicketCategory,
  ) {
    return this.supportService.getAdminTickets({
      search,
      status,
      priority,
      category,
    });
  }

  @Patch('admin/tickets/:id')
  @UseGuards(RoleGuard)
  @Roles(Role.ADMIN, Role.SUPERADMIN)
  updateTicketAsAdmin(
    @Param('id') id: string,
    @Body() dto: UpdateSupportTicketDto,
  ) {
    return this.supportService.updateTicketAsAdmin(id, dto);
  }

  @Post('admin/tickets/:id/messages')
  @UseGuards(RoleGuard)
  @Roles(Role.ADMIN, Role.SUPERADMIN)
  replyAsAdmin(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: ReplySupportTicketDto,
  ) {
    return this.supportService.replyAsAdmin(id, req.user.id, dto);
  }
}
