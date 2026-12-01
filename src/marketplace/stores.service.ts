import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateStoreDto, UpdateOrderStatusDto } from './dto/store.dto';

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
}
