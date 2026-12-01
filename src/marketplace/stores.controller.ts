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
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { CreateStoreDto, UpdateOrderStatusDto } from './dto/store.dto';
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

  @Post()
  @ApiOperation({ summary: 'Create a new store application' })
  createStore(@Req() req: any, @Body() dto: CreateStoreDto) {
    return this.service.createStore(req.user.userId, dto);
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
}
