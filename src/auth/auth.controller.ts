import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Redirect,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { promisify } from 'node:util';
import { LoginDto } from './dto/login.dto.js';
import { AuthService } from './service/auth.service.js';

declare module 'express-session' {
  interface SessionData {
    user?: { id: number; email: string };
  }
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(200)
  async login(@Body() body: LoginDto, @Req() req: Request) {
    const user = await this.authService.validateUser(body);
    await promisify(req.session.regenerate).call(req.session);
    req.session.user = user;
    return { success: true };
  }

  @Post('logout')
  @Redirect('/auth/login', 303)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { path, httpOnly, secure, sameSite } = req.session.cookie;
    await promisify(req.session.destroy).call(req.session);
    res.clearCookie('connect.sid', { path, httpOnly, secure: secure === true, sameSite });
  }

  @Get('login')
  @Header('Cache-Control', 'no-store')
  async page(@Req() req: Request, @Res() res: Response) {
    const sessionUser = req.session.user;
    if (sessionUser && await this.authService.findActiveAccount(sessionUser.id)) {
      return res.redirect('/dashboard');
    }
    return res.render('login', { layout: false });
  }
}
