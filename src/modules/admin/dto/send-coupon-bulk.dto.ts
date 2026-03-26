import { IsArray, IsUUID, ArrayMinSize } from 'class-validator';

export class SendCouponBulkDto {
  @IsArray()
  @IsUUID(4, { each: true })
  @ArrayMinSize(1)
  userIds: string[];

  @IsUUID(4)
  couponId: string;
}
