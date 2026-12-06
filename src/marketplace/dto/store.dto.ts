import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateStoreDto {
  @ApiProperty({ example: 'Paws & Claws Pet Shop' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 'Ethical pet supplies, nutrition, and accessories.' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({ example: '+8801712345678' })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiProperty({ example: 'House 12, Road 4, Dhanmondi, Dhaka' })
  @IsString()
  @IsNotEmpty()
  address: string;

  @ApiPropertyOptional({ example: 'https://cdn.petnest.com/stores/logo.png' })
  @IsString()
  @IsOptional()
  logo?: string;
}

export enum OrderStatusDto {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  SHIPPED = 'SHIPPED',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
}

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: OrderStatusDto })
  @IsEnum(OrderStatusDto)
  status: OrderStatusDto;
}

export enum StoreStatusDto {
  PENDING = 'PENDING',
  RESUBMITTED = 'RESUBMITTED',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

export class AdminUpdateStoreStatusDto {
  @ApiProperty({ enum: StoreStatusDto })
  @IsEnum(StoreStatusDto)
  status: StoreStatusDto;

  @ApiPropertyOptional({ example: 'Incomplete business verification details.' })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  rejectionReason?: string;
}

export class AdminCreateStoreDto extends CreateStoreDto {
  @ApiPropertyOptional({ description: 'Optional owner userId; defaults to current admin' })
  @IsString()
  @IsOptional()
  userId?: string;
}

export class SubmitStoreVerificationDto {
  @ApiProperty({ example: '19951234567890123' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  nidNumber: string;

  @ApiProperty({ example: 'https://cdn.petnest.com/marketplace/nid-front.jpg' })
  @IsString()
  @IsNotEmpty()
  nidFrontUrl: string;

  @ApiProperty({ example: 'https://cdn.petnest.com/marketplace/nid-back.jpg' })
  @IsString()
  @IsNotEmpty()
  nidBackUrl: string;

  @ApiProperty({ example: '123456789012' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  tinNumber: string;

  @ApiProperty({ example: 'https://cdn.petnest.com/marketplace/tin-cert.pdf' })
  @IsString()
  @IsNotEmpty()
  tinCertificateUrl: string;
}

export enum AdminVerificationDecisionDto {
  VERIFIED = 'VERIFIED',
  REJECTED = 'REJECTED',
}

export class AdminUpdateStoreVerificationDto {
  @ApiProperty({ enum: AdminVerificationDecisionDto })
  @IsEnum(AdminVerificationDecisionDto)
  verificationStatus: AdminVerificationDecisionDto;

  @ApiPropertyOptional({ example: 'NID photo is blurry. Please re-upload clearly.' })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  rejectionReason?: string;
}

export enum PendingChangesDecisionDto {
  APPROVE = 'APPROVE',
  REJECT = 'REJECT',
}

export class AdminReviewPendingChangesDto {
  @ApiProperty({ enum: PendingChangesDecisionDto })
  @IsEnum(PendingChangesDecisionDto)
  decision: PendingChangesDecisionDto;

  @ApiPropertyOptional({ example: 'Please provide a clearer store description.' })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  rejectionReason?: string;
}
