import { Transform } from 'class-transformer';
import {
  IsDateString, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min,
} from 'class-validator';

const datePattern = /^(?!0000)\d{4}-\d{2}-\d{2}$/;
const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class CreateVendorBillDto {
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  contractorId: number;

  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  projectId: number;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  billNumber: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  description: string;

  @Matches(datePattern)
  @IsDateString({ strict: true })
  billDate: string;

  @IsString()
  amount: string;
}

export class DecideVendorBillDto {
  @IsIn(['approved', 'rejected'])
  decision: 'approved' | 'rejected';
}

export class ScheduleInstallmentDto {
  @IsOptional()
  @Matches(datePattern)
  @IsDateString({ strict: true })
  dueOn?: string | null;
}

export class CreateInstallmentDto extends ScheduleInstallmentDto {
  @IsString()
  amount: string;
}

export class PayInstallmentDto {
  @Matches(datePattern)
  @IsDateString({ strict: true })
  paidOn: string;
}
