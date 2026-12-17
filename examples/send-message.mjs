// Send a text message and an image.
//   MAYTAPI_PRODUCT_ID=... MAYTAPI_TOKEN=... node examples/send-message.mjs 905301234567
import { Maytapi, MaytapiError } from 'maytapi';

const to = process.argv[2];
if (!to) {
  console.error('usage: node examples/send-message.mjs <number with country code>');
  process.exit(1);
}

const client = new Maytapi(); // reads MAYTAPI_PRODUCT_ID / MAYTAPI_TOKEN

try {
  const [phone] = await client.listPhones();
  if (!phone) throw new Error('No phone on this product. Link one in the console first.');
  console.log('status:', await client.status(phone.id));

  const res = await client.sendText(phone.id, to, 'Hello from Node.js');
  console.log('sent text:', res.data?.msgId);

  await client.sendMedia(phone.id, to, 'https://maytapi.com/favicon.png', { caption: 'An image' });
  console.log('sent image');
} catch (err) {
  if (err instanceof MaytapiError) {
    console.error('Maytapi error:', err.status, err.message, err.code);
    process.exit(1);
  }
  throw err;
}
