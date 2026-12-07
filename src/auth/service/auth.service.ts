import {
    BadRequestException,
    ConflictException,
    Injectable,
    UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Users } from '../../database/entities/users.entity.js';
import { CreateEmployeeDto } from '../dto/create-employee.dto.js';
import { QueryFailedError, Repository } from 'typeorm';
import { LoginDto } from '../dto/login.dto.js';
import * as bcrypt from 'bcrypt';

@Injectable()
export class AuthService {
    constructor(
        @InjectRepository (Users)
        private readonly userRepo : Repository<Users>,
    ){}

    async createEmployee({ email, password, role }: CreateEmployeeDto): Promise<void> {
        if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
            throw new BadRequestException('ใช้รหัสผ่านอย่างน้อย 8 ตัวอักษร และไม่เกิน 72 ไบต์');
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        try {
            await this.userRepo.insert({ email, password: hashedPassword, role });
        } catch (error) {
            if (error instanceof QueryFailedError && error.driverError.code === '23505') {
                throw new ConflictException('อีเมลนี้ถูกใช้สมัครแล้ว');
            }
            throw error;
        }
    }

    async findActiveAccount(id: number) {
        return this.userRepo.findOne({
            where: { id, isActive: true },
            select: { id: true, email: true, role: true },
        });
    }

    async validateUser(Dto:LoginDto):Promise<{id: number, email: string}>{
        const user = await this.userRepo.findOne({where: {email: Dto.email, isActive: true}})
        if(!user){
            throw new UnauthorizedException ("Invalid credentials")
        }
        const status = await bcrypt.compare(Dto.password, user.password);
        if(!status){
            throw new UnauthorizedException ("Invalid credentials")
        }
        return {id: user.id, email: user.email}
    }
}
    
