import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class RefundOrderDto {
  /** 退款原因（店长必填，用于订单留痕与异常对账） */
  @IsString()
  @Length(1, 255, { message: '退款原因不能为空且不超过 255 字' })
  reason: string;

  /** 是否回补库存，默认回补（PRD 4.15） */
  @IsOptional()
  @IsBoolean()
  restock?: boolean;
}
