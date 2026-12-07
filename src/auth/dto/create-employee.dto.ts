import { IsIn } from 'class-validator';
import { UserRole } from '../../database/entities/user-role.js';
import { LoginDto } from './login.dto.js';

export class CreateEmployeeDto extends LoginDto {
  @IsIn([UserRole.Manager, UserRole.Employee])
  role: UserRole.Manager | UserRole.Employee;
}
