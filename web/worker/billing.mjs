import { admin, reportAccess, reportReference } from './report-permissions.mjs';
import Stripe from 'stripe';
import { ClientError } from './assessment.mjs';

function api(env) {
  if (!env.STRIPE_API_KEY || (env.STRIPE_REQUIRE_LIVE && !/^[rs]k_live_/.test(env.STRIPE_API_KEY))) throw new ClientError('Checkout is temporarily unavailable.', 503);
  return new Stripe(env.STRIPE_API_KEY, { httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 2 });
}

async function account(env, uid) {
  const [row] = await admin(env, '/rest/v1/billing_accounts?user_id=eq.' + encodeURIComponent(uid));
  return row;
}

async function customer(env, stripe, user) {
  let row = await account(env, user.id);
  if (!row) {
    const created = await stripe.customers.create({email:user.email,metadata:{davapprove_user:user.id}},
      {idempotencyKey:'davapprove-user-' + user.id});
    await admin(env, '/rest/v1/billing_accounts', 'POST', {user_id:user.id, customer:created.id}, 'resolution=ignore-duplicates');
    row = await account(env, user.id);
  }
  if (row?.deleting || !row?.customer) throw new ClientError('Account deletion is in progress.',409);
  return row.customer;
}

export function checkoutPrice(monthly) {
  return {
    currency:'usd', unit_amount:monthly ? 4900 : 1900,
    product:monthly ? 'prod_davapprove_monthly' : 'prod_davapprove_full_report',
    ...(monthly && {recurring:{interval:'month'}})
  };
}

export async function checkout(env, user, input, origin) {
  const ref = await reportReference(user,input);
  const monthly = input.plan === 'monthly';
  if (!monthly && input.plan !== 'report') throw new ClientError('Select a purchase option.',422);
  if (await reportAccess(env,user,ref)) throw new ClientError('You already have access. Open your report.',409);
  const stripe = api(env);
  const id = await customer(env,stripe,user);
  const price = monthly ? 'monthly_4900' : 'report_1900';
  const price_data = checkoutPrice(monthly);
  const active = monthly && await stripe.subscriptions.list({customer:id,status:'all',limit:100});
  if (active && active.data.some(s => !['canceled','incomplete_expired'].includes(s.status)))
    throw new ClientError('An existing subscription is available in account settings.',409);
  if (!monthly) {
    // A buyer can return before the webhook or retry in a second tab.
    const recent = await stripe.checkout.sessions.list({customer:id,status:'complete',limit:100});
    const paid = recent.data.find(s => s.mode==='payment' && s.payment_status==='paid' &&
      s.metadata?.report_key===ref && s.metadata?.davapprove_user===user.id && [1900,3900].includes(s.amount_total) && s.currency==='usd');
    if (paid) {
      await applyEvent(env,{type:'checkout.session.completed',data:{object:paid}});
      return {url:origin+'/?report=pending&paid=1'};
    }
  }
  const open = await stripe.checkout.sessions.list({customer:id,status:'open',limit:100});
  const mode = monthly ? 'subscription' : 'payment';
  const previous = open.data.find(s => s.mode===mode && s.metadata?.davapprove_price===price && s.amount_total===price_data.unit_amount && s.currency==='usd' && (monthly || s.metadata?.report_key===ref));
  if (previous) return {url:previous.url};
  const metadata = {davapprove_user:user.id,davapprove_price:price};
  const session = await stripe.checkout.sessions.create({
    mode, customer:id, line_items:[{price_data,quantity:1}], integration_identifier:'davapprove_reports_kqzbtvnm',
    metadata:monthly ? metadata : {...metadata,report_key:ref}, ...(monthly && {subscription_data:{metadata}}),
    success_url:origin+'/?report=pending&paid=1',cancel_url:origin+'/?report=pending',
  }, {idempotencyKey:[id,price,monthly?'monthly':ref,origin,Math.floor(Date.now()/300000)].join('/')});
  return {url:session.url};
}

export async function portal(env,user,origin) {
  const row = await account(env,user.id);
  if (!row?.customer) throw new ClientError('This account has no Stripe purchases.',404);
  const session = await api(env).billingPortal.sessions.create({customer:row.customer,
    configuration:env.STRIPE_PORTAL_CONFIG, return_url:origin+'/'});
  return {url:session.url};
}

export async function webhook(request,env) {
  let event;
  if (!env.STRIPE_WEBHOOK_SECRET) throw new ClientError('Billing is temporarily unavailable.',503);
  try {
    event = await Stripe.webhooks.constructEventAsync(await request.text(),request.headers.get('stripe-signature'),
      env.STRIPE_WEBHOOK_SECRET,undefined,Stripe.createSubtleCryptoProvider());
  } catch { throw new ClientError('Invalid Stripe signature.',400); }
  if (env.STRIPE_REQUIRE_LIVE && event.livemode !== true) throw new ClientError('Live payment event required.',400);
  return applyEvent(env,event);
}

export async function applyEvent(env,event) {
  const o = event.data.object;
  if (!o.customer) return;
  const [row] = await admin(env,'/rest/v1/billing_accounts?customer=eq.'+encodeURIComponent(o.customer));
  if (!row || row.deleting) return;
  const uid = row.user_id;
  const update = {uid,paid:0,ends:0,changed:0,cancelled:null};
  if (['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)) {
    if (o.mode==='payment' && o.payment_status==='paid' && o.metadata?.davapprove_user===uid &&
        o.metadata.report_key && [1900,3900].includes(o.amount_total) && o.currency==='usd')
      await admin(env,'/rest/v1/report_purchases','POST',{user_id:uid,report_key:o.metadata.report_key},'resolution=ignore-duplicates');
    return;
  }
  if (event.type==='invoice.paid') {
    const lines = o.lines.data.filter(l => (env.STRIPE_MONTHLY_PRICE_ID && l.pricing?.price_details?.price===env.STRIPE_MONTHLY_PRICE_ID) ||
      (l.pricing?.price_details?.product==='prod_davapprove_monthly' && l.amount===4900 &&
       o.currency==='usd' && o.parent?.subscription_details?.metadata?.davapprove_user===uid &&
       o.parent.subscription_details.metadata.davapprove_price==='monthly_4900'));
    const sub = o.parent?.subscription_details?.subscription;
    if (!lines.length || !sub || !(o.amount_paid>0)) return;
    Object.assign(update,{sub,paid:o.status_transitions.paid_at,ends:Math.max(...lines.map(l=>l.period.end))});
  } else if (['customer.subscription.updated','customer.subscription.deleted'].includes(event.type)) {
    if (o.metadata?.davapprove_user!==uid) return;
    const current = event.type.endsWith('.deleted') ? o : await api(env).subscriptions.retrieve(o.id);
    Object.assign(update,{sub:o.id,cancelled:!!(current.cancel_at_period_end || current.cancel_at || current.status==='canceled'),changed:event.created});
  } else return;
  await admin(env,'/rest/v1/rpc/record_report_subscription','POST',update);
}

export async function deleteAccount(env,user) {
  await admin(env,'/rest/v1/billing_accounts','POST',{user_id:user.id,deleting:true},'resolution=merge-duplicates');
  const row = await account(env,user.id);
  if (row.customer) {
    const stripe = api(env);
    const c = await stripe.customers.retrieve(row.customer);
    if (!c.deleted) await stripe.customers.del(c.id);
  }
  for (;;) {
    const files = await admin(env,'/rest/v1/rpc/account_storage_paths','POST',{uid:user.id});
    if (!files.length) break;
    await admin(env,'/storage/v1/object/project-documents','DELETE',{prefixes:files.map(f=>f.name)});
  }
  await admin(env,'/auth/v1/admin/users/'+encodeURIComponent(user.id),'DELETE');
}
