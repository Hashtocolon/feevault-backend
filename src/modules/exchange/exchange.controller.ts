import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ExchangeService } from './exchange.service';

@Controller()
@UseGuards(JwtAuthGuard)
export class ExchangeController {
  constructor(private readonly exchangeService: ExchangeService) {}

  @Post('exchange/posts')
  async createPost(
    @CurrentUser('id') userId: string,
    @Body()
    body: {
      postType: 'need_truck' | 'free_truck';
      originCity: string;
      destinationCity?: string;
      preferredDirection?: string;
      vehicleSizeFt: number;
      capacityMt?: number;
      requiredTempC?: number;
      timeWindowNote?: string;
    },
  ) {
    return this.exchangeService.createPost(userId, body);
  }

  @Get('exchange/posts')
  async listPosts(
    @CurrentUser('id') userId: string,
    @Query()
    query: {
      postType?: string;
      originCity?: string;
      vehicleSizeFt?: string;
      capacityMt?: string;
      requiredTempC?: string;
      mine?: string;
    },
  ) {
    return this.exchangeService.listPosts(userId, query);
  }

  @Patch('exchange/posts/:postId/close')
  async closePost(
    @CurrentUser('id') userId: string,
    @Param('postId') postId: string,
  ) {
    return this.exchangeService.closePost(userId, postId);
  }

  @Post('exchange/posts/:postId/bids')
  async submitBid(
    @CurrentUser('id') userId: string,
    @Param('postId') postId: string,
    @Body() body: { quotedPrice: number },
  ) {
    return this.exchangeService.submitBid(userId, postId, body);
  }

  @Get('exchange/posts/:postId/bids')
  async listBids(
    @CurrentUser('id') userId: string,
    @Param('postId') postId: string,
  ) {
    return this.exchangeService.listBidsForPost(userId, postId);
  }

  @Post('exchange/bids/:bidId/accept')
  async acceptBid(
    @CurrentUser('id') userId: string,
    @Param('bidId') bidId: string,
  ) {
    return this.exchangeService.acceptBid(userId, bidId);
  }

  @Post('exchange/posts/:postId/messages')
  async sendPostMessage(
    @CurrentUser('id') userId: string,
    @Param('postId') postId: string,
    @Body() body: { messageText: string },
  ) {
    return this.exchangeService.sendPostMessage(userId, postId, body);
  }

  @Get('exchange/posts/:postId/messages')
  async listPostMessages(@Param('postId') postId: string) {
    return this.exchangeService.listPostMessages(postId);
  }

  @Patch('exchange/bids/:bidId/assign')
  async assignBidVehicleDriver(
    @CurrentUser('id') userId: string,
    @Param('bidId') bidId: string,
    @Body()
    body: { vehicleNumber: string; driverName: string; driverPhone: string },
  ) {
    return this.exchangeService.assignBidVehicleDriver(userId, bidId, body);
  }

  @Patch('admin/vendors/:userId/blacklist')
  async setVendorBlacklist(
    @CurrentUser('role') role: string,
    @Param('userId') targetUserId: string,
    @Body() body: { isBlacklisted: boolean; reason?: string },
  ) {
    const r = String(role || '').toLowerCase();
    if (!r.includes('admin') && r !== 'dispute_manager') {
      throw new ForbiddenException('Only admins can blacklist vendors');
    }
    return this.exchangeService.setVendorBlacklist(targetUserId, body);
  }
}
