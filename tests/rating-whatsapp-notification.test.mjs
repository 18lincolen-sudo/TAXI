import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gasRoot = path.join(repositoryRoot, 'GS');

test('completed ride notification sends a structured rating button only when a token exists', async () => {
  const source = await fs.readFile(
    path.join(gasRoot, 'notifications', 'NotificationCustomerService.gs'),
    'utf8'
  );
  const sentMessages = [];
  const notificationService = {
    _getOrderIdFromOrder: () => 'TAXI/1022',
    _sendWithRetry: (name, send) => send(),
    _sendToWhatsApp: (...args) => {
      sentMessages.push(args);
      return { ok: true };
    }
  };
  const members = vm.runInNewContext(
    `${source}\n_getNotificationCustomerServiceMembers()`,
    { NotificationService: notificationService }
  );

  members.sendRideCompletedToCustomer({
    customer_phone: '0500000000',
    rating_token: 'a+b=',
    order_id: 'TAXI/1022'
  }, { driver_name: 'Driver' }, {});
  assert.deepEqual(JSON.parse(JSON.stringify(sentMessages[0][0])), {
    messageType: 'url_button',
    text: '✅ הנסיעה TAXI/1022 הסתיימה. תודה שבחרתם בנו!\nהנהג: Driver\n\nנשמח לשמוע ממך חוות דעת על הנסיעה:',
    buttonText: '⭐ דרג את הנסיעה',
    url: 'https://taxi-pro-il.netlify.app/rate-ride?orderId=TAXI%2F1022&token=a%2Bb%3D',
    footer: 'תודה שבחרת בנו'
  });
  assert.deepEqual(JSON.parse(JSON.stringify(sentMessages[0][1])), {});
  assert.equal(sentMessages[0][2], '0500000000');
  assert.equal(sentMessages[0][4], 'passenger');

  sentMessages.length = 0;
  members.sendRideCompletedToCustomer({
    customer_phone: '0500000000',
    order_id: 'TAXI-1023'
  }, {}, {});
  assert.equal(typeof sentMessages[0][0], 'string');
  assert.equal(sentMessages[0][0].includes('/rate-ride'), false);
});

test('GAS transport forwards URL-button fields separately to the existing bridge endpoint', async () => {
  const source = await fs.readFile(
    path.join(gasRoot, 'integrations', 'WhatsAppTransport.gs'),
    'utf8'
  );
  let request;
  const members = vm.runInNewContext(
    `${source}\n_getWhatsAppTransportMembers()`,
    {
      Utils: {
        getWhatsAppUrls: () => ['https://bridge.example'],
        getSecret: () => 'test-bridge-key',
        PhoneFormatter: { toWhatsappJid: value => value }
      },
      UrlFetchApp: {
        fetch: (url, options) => {
          request = { url, options };
          return {
            getResponseCode: () => 200,
            getContentText: () => JSON.stringify({ ok: true, messageId: 'message-id' })
          };
        }
      }
    }
  );

  const result = members._sendRawMessage('0500000000@s.whatsapp.net', {
    messageType: 'url_button',
    text: 'Rate your ride',
    buttonText: '⭐ דרג את הנסיעה',
    url: 'https://taxi-pro-il.netlify.app/rate-ride?orderId=TAXI-1022&token=token',
    footer: 'תודה שבחרת בנו'
  }, {}, 5000, { isJid: true, role: 'passenger' });

  const body = JSON.parse(request.options.payload);
  assert.equal(result.ok, true);
  assert.equal(request.url, 'https://bridge.example/new-order');
  assert.equal(body.messageType, 'url_button');
  assert.equal(body.text, 'Rate your ride');
  assert.equal(body.buttonText, '⭐ דרג את הנסיעה');
  assert.equal(body.url, 'https://taxi-pro-il.netlify.app/rate-ride?orderId=TAXI-1022&token=token');
  assert.equal(body.footer, 'תודה שבחרת בנו');
  assert.equal(body.role, 'passenger');
});
