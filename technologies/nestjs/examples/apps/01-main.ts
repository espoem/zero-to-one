import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './01-rooms.ts';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.enableShutdownHooks();
await app.listen(process.env.PORT ?? 3000);
