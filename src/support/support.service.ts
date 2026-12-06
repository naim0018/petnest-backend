import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CreateSupportTicketDto,
  ReplySupportTicketDto,
  UpdateSupportTicketDto,
} from './dto/support.dto';
import {
  NotificationType,
  Role,
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from 'prisma/generated/prisma/client';

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private async generateTicketNumber(): Promise<string> {
    const count = await this.prisma.supportTicket.count();
    const num = 1001 + count;
    return `SUP-${num}`;
  }

  async createTicket(userId: string, dto: CreateSupportTicketDto) {
    const ticketNumber = await this.generateTicketNumber();

    const ticket = await this.prisma.supportTicket.create({
      data: {
        ticketNumber,
        userId,
        subject: dto.subject.trim(),
        category: dto.category || TicketCategory.GENERAL,
        priority: dto.priority || TicketPriority.MEDIUM,
        status: TicketStatus.OPEN,
        messages: {
          create: {
            senderId: userId,
            isAdminReply: false,
            message: dto.message.trim(),
          },
        },
      },
      include: {
        user: {
          select: { id: true, name: true, email: true, profile: { select: { avatar: true } } },
        },
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            sender: {
              select: { id: true, name: true, role: true, profile: { select: { avatar: true } } },
            },
          },
        },
      },
    });

    await this.notificationsService.createAndEmit({
      type: NotificationType.SYSTEM,
      title: `New Support Ticket ${ticket.ticketNumber}`,
      message: `${(ticket as any).user?.name || 'User'}: ${ticket.subject}`,
      targetRole: Role.ADMIN,
      actionUrl: '/admin/help/support',
      data: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
    });

    return ticket;
  }

  async getMyTickets(userId: string, status?: TicketStatus) {
    return this.prisma.supportTicket.findMany({
      where: {
        userId,
        ...(status ? { status } : {}),
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: { select: { messages: true } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
  }

  async getTicketById(ticketId: string, userId: string, userRole: Role) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        user: {
          select: { id: true, name: true, email: true, profile: { select: { avatar: true } } },
        },
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            sender: {
              select: { id: true, name: true, role: true, profile: { select: { avatar: true } } },
            },
          },
        },
      },
    });

    if (!ticket) {
      throw new NotFoundException('Support ticket not found');
    }

    const isAdmin = userRole === Role.ADMIN || userRole === Role.SUPERADMIN;
    if (!isAdmin && ticket.userId !== userId) {
      throw new ForbiddenException('You do not have access to this ticket');
    }

    return ticket;
  }

  async replyAsUser(ticketId: string, userId: string, dto: ReplySupportTicketDto) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: { user: { select: { name: true } } },
    });

    if (!ticket) {
      throw new NotFoundException('Support ticket not found');
    }

    if (ticket.userId !== userId) {
      throw new ForbiddenException('You do not have access to this ticket');
    }

    const nextStatus =
      ticket.status === TicketStatus.RESOLVED || ticket.status === TicketStatus.CLOSED
        ? TicketStatus.OPEN
        : ticket.status;

    const [message] = await this.prisma.$transaction([
      this.prisma.supportMessage.create({
        data: {
          ticketId,
          senderId: userId,
          isAdminReply: false,
          message: dto.message.trim(),
        },
        include: {
          sender: {
            select: { id: true, name: true, role: true, profile: { select: { avatar: true } } },
          },
        },
      }),
      this.prisma.supportTicket.update({
        where: { id: ticketId },
        data: { status: nextStatus, updatedAt: new Date() },
      }),
    ]);

    await this.notificationsService.createAndEmit({
      type: NotificationType.SYSTEM,
      title: `Reply on ${ticket.ticketNumber}`,
      message: `${ticket.user.name} replied to "${ticket.subject}"`,
      targetRole: Role.ADMIN,
      actionUrl: '/admin/help/support',
      data: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
    });

    return message;
  }

  async getAdminStats() {
    const [total, open, inProgress, resolved] = await Promise.all([
      this.prisma.supportTicket.count(),
      this.prisma.supportTicket.count({ where: { status: TicketStatus.OPEN } }),
      this.prisma.supportTicket.count({ where: { status: TicketStatus.IN_PROGRESS } }),
      this.prisma.supportTicket.count({ where: { status: TicketStatus.RESOLVED } }),
    ]);

    return { total, open, inProgress, resolved };
  }

  async getAdminTickets(params: {
    search?: string;
    status?: TicketStatus;
    priority?: TicketPriority;
    category?: TicketCategory;
  }) {
    const { search, status, priority, category } = params;

    return this.prisma.supportTicket.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(priority ? { priority } : {}),
        ...(category ? { category } : {}),
        ...(search
          ? {
              OR: [
                { ticketNumber: { contains: search, mode: 'insensitive' } },
                { subject: { contains: search, mode: 'insensitive' } },
                { user: { name: { contains: search, mode: 'insensitive' } } },
                { user: { email: { contains: search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        user: {
          select: { id: true, name: true, email: true, profile: { select: { avatar: true } } },
        },
        _count: { select: { messages: true } },
      },
    });
  }

  async updateTicketAsAdmin(ticketId: string, dto: UpdateSupportTicketDto) {
    const existing = await this.prisma.supportTicket.findUnique({ where: { id: ticketId } });
    if (!existing) {
      throw new NotFoundException('Support ticket not found');
    }

    return this.prisma.supportTicket.update({
      where: { id: ticketId },
      data: {
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.priority ? { priority: dto.priority } : {}),
        ...(dto.status === TicketStatus.RESOLVED ? { resolvedAt: new Date() } : {}),
      },
      include: {
        user: {
          select: { id: true, name: true, email: true, profile: { select: { avatar: true } } },
        },
        _count: { select: { messages: true } },
      },
    });
  }

  async replyAsAdmin(ticketId: string, adminId: string, dto: ReplySupportTicketDto) {
    const ticket = await this.prisma.supportTicket.findUnique({ where: { id: ticketId } });
    if (!ticket) {
      throw new NotFoundException('Support ticket not found');
    }

    const nextStatus =
      ticket.status === TicketStatus.OPEN ? TicketStatus.IN_PROGRESS : ticket.status;

    const [message] = await this.prisma.$transaction([
      this.prisma.supportMessage.create({
        data: {
          ticketId,
          senderId: adminId,
          isAdminReply: true,
          message: dto.message.trim(),
        },
        include: {
          sender: {
            select: { id: true, name: true, role: true, profile: { select: { avatar: true } } },
          },
        },
      }),
      this.prisma.supportTicket.update({
        where: { id: ticketId },
        data: { status: nextStatus, updatedAt: new Date() },
      }),
    ]);

    await this.notificationsService.createAndEmit({
      type: NotificationType.SYSTEM,
      title: `Support Reply (${ticket.ticketNumber})`,
      message: `Admin replied to "${ticket.subject}"`,
      userId: ticket.userId,
      actionUrl: '/user/help/support',
      data: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
    });

    return message;
  }
}
