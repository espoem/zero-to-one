// The app on a device. Usage: node notes.ts <database file> list | write <note> <text> | delete <note> | sync [server]
import { Device } from './device.ts';
import { sync } from './sync.ts';

const [path, command, note, text] = process.argv.slice(2);
if (path === undefined) throw new Error('missing database file');
const device = new Device(path);

switch (command) {
  case 'list':
    break;
  case 'write':
    if (note === undefined || text === undefined) throw new Error('write needs a note and a text');
    device.write(note, text);
    break;
  case 'delete':
    if (note === undefined) throw new Error('delete needs a note');
    device.write(note, null);
    break;
  case 'sync':
    await sync(device, note ?? 'http://127.0.0.1:4220');
    break;
  default:
    throw new Error('use list, write, delete or sync');
}
console.table(device.notes());
device.db.close();
