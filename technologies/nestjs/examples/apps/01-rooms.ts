import 'reflect-metadata';
import { Controller, Get, Injectable, Module, NotFoundException, Param } from '@nestjs/common';

export interface Room {
  id: string;
  seats: number;
}

@Injectable()
export class RoomsService {
  private readonly rooms: Room[] = [
    { id: 'blue', seats: 4 },
    { id: 'green', seats: 12 },
  ];

  all(): Room[] {
    return this.rooms;
  }

  one(id: string): Room {
    const room = this.rooms.find((candidate) => candidate.id === id);
    if (!room) throw new NotFoundException(`Room ${id} does not exist`);
    return room;
  }
}

@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Get()
  all(): Room[] {
    return this.rooms.all();
  }

  @Get(':id')
  one(@Param('id') id: string): Room {
    return this.rooms.one(id);
  }
}

@Module({ controllers: [RoomsController], providers: [RoomsService] })
export class RoomsModule {}

@Module({ imports: [RoomsModule] })
export class AppModule {}
