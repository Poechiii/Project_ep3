import { Transform } from 'class-transformer';
import { IsDateString, IsInt, IsNotEmpty, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const datePattern = /^(?!0000)\d{4}-\d{2}-\d{2}$/;

export class CreateProjectDto {
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  customerId: number;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  reference: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsString()
  contractAmount: string;
}

export class CreateInvoiceDto {
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  projectId: number;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  invoiceNumber: string;

  @Matches(datePattern)
  @IsDateString({ strict: true })
  issueDate: string;

  @IsString()
  amount: string;
}

export class RecordReceiptDto {
  @Matches(datePattern)
  @IsDateString({ strict: true })
  receivedOn: string;
}
