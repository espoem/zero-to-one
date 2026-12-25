// Stands in for two systems that the shop does not own: a slow catalogue and a mail service.
import { createServer } from 'node:http';
import { text } from 'node:stream/consumers';
import { setTimeout as sleep } from 'node:timers/promises';
import { outsideUrl } from './config.ts';

const products: Record<string, object> = {
  lamp: { name: 'Desk lamp', price: '19.90' },
};
let productRequests = 0;
let mailRequests = 0;
/** One mail for each ID, although a request may come twice. */
const mails = new Map<string, string>();

const server = createServer(async (request, response) => {
  const [, kind, id = ''] = (request.url ?? '').split('/');
  if (kind === 'products') {
    productRequests += 1;
    await sleep(300);
    response.writeHead(id in products ? 200 : 404).end(JSON.stringify(products[id]));
  } else if (kind === 'mails') {
    mailRequests += 1;
    const customer = await text(request);
    await sleep(20);
    mails.set(id, customer);
    response.writeHead(204).end();
  } else {
    response.end(JSON.stringify({ productRequests, mailRequests, mails: [...mails.values()] }));
  }
});
server.listen(Number(new URL(outsideUrl).port), () => console.log('outside ready'));
process.once('SIGTERM', () => server.close());
