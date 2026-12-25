// Started by a test in its own process: the module forgets to register the service.
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { RoomsController } from './01-rooms.ts';

@Module({ controllers: [RoomsController] })
class BrokenModule {}

await NestFactory.create(BrokenModule, new NodeAdapter());
