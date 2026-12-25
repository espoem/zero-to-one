import { Injectable, Module, type DynamicModule } from '@nestjs/common';
import { BullModule, InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { createPostgresBackend, UnrecoverableError, type Job, type Queue } from 'bullmq';

export interface Invoice {
  bookingId: number;
}

/** What the workers have done. A real application would send a mail here. */
@Injectable()
export class Mailbox {
  readonly attempts: string[] = [];
  readonly sent: number[] = [];
}

@Processor('invoices', { concurrency: 5 })
export class InvoiceWorker extends WorkerHost {
  constructor(private readonly mailbox: Mailbox) {
    super();
  }

  async process(job: Job<Invoice>): Promise<void> {
    const { bookingId } = job.data;
    this.mailbox.attempts.push(`${bookingId}/${job.attemptsMade}`);
    if (bookingId < 0) throw new UnrecoverableError('There is no such booking.');
    if (bookingId === 13 && job.attemptsMade < 2) throw new Error('The mail server is down.');
    this.mailbox.sent.push(bookingId);
  }
}

@Injectable()
export class InvoicesService {
  constructor(@InjectQueue('invoices') private readonly queue: Queue<Invoice>) {}

  /** The ID of the job keeps the same invoice from being added twice. It must not contain a colon. */
  async request(bookingId: number): Promise<void> {
    await this.queue.add('send', { bookingId }, { jobId: `booking-${bookingId}` });
  }

  counts(): Promise<Record<string, number>> {
    return this.queue.getJobCounts('completed', 'failed', 'waiting', 'active', 'delayed');
  }
}

/** Workers and the API can be different processes. Only one of them needs `InvoiceWorker`. */
@Module({})
export class InvoicesModule {
  static forRoot(databaseUrl: string): DynamicModule {
    return {
      module: InvoicesModule,
      imports: [
        BullModule.forRoot({
          backendFactory: createPostgresBackend,
          connection: { connectionString: databaseUrl, migrate: true },
          defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 20 } },
        }),
        BullModule.registerQueue({ name: 'invoices' }),
      ],
      providers: [Mailbox, InvoiceWorker, InvoicesService],
    };
  }
}
