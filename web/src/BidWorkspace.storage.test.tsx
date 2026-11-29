import {afterEach, expect, it, vi} from 'vitest';
import {act, cleanup, render, screen} from '@testing-library/react';
import BidWorkspace from './BidWorkspace';
const {request,requestLive}=vi.hoisted(()=>({request:vi.fn(),requestLive:vi.fn()}));
vi.mock('./bidStorage',()=>({bidRequest:request}));
vi.mock('./api',()=>({requestLive}));
afterEach(()=>{cleanup();request.mockReset();requestLive.mockReset();sessionStorage.clear();});
function event(source:any,origin=location.origin){return new MessageEvent('message',{origin,source,data:{channel:'davapprove-bids',requestId:'request-1',operation:'list'}});}
it('accepts messages only from its own same-origin frame',async()=>{
 render(<BidWorkspace accountKey="alice@example.test" />);
 const target={postMessage:vi.fn()};
 Object.defineProperty(screen.getByTitle('Early bid assessment workspace'),'contentWindow',{value:target});
 request.mockResolvedValue([]);
 await act(async()=>{window.dispatchEvent(event(target,'https://evil.example'));window.dispatchEvent(event({postMessage:vi.fn()}));});
 expect(request).not.toHaveBeenCalled();
 await act(async()=>{window.dispatchEvent(event(target));});
 expect(request).toHaveBeenCalledWith('list',{},expect.any(Map),'alice@example.test');
 expect(target.postMessage).toHaveBeenCalledWith(expect.objectContaining({result:[]}),location.origin);
});
it('never delivers a response after the account changes',async()=>{
 let resolve!:(x:any)=>void;
 request.mockReturnValue(new Promise(r=>{resolve=r;}));
 const {rerender}=render(<BidWorkspace accountKey="alice@example.test" />);
 const target={postMessage:vi.fn()};
 Object.defineProperty(screen.getByTitle('Early bid assessment workspace'),'contentWindow',{value:target});
 await act(async()=>{window.dispatchEvent(event(target));});
 rerender(<BidWorkspace accountKey="bob@example.test" />);
 await act(async()=>{resolve([{title:'Alice private bid'}]);});
 expect(target.postMessage).not.toHaveBeenCalled();
});
it('sample mode cannot save to a signed-in account',async()=>{
 render(<BidWorkspace accountKey="alice@example.test" enabled={false} />);
 const target={postMessage:vi.fn()};
 Object.defineProperty(screen.getByTitle('Early bid assessment workspace'),'contentWindow',{value:target});
 await act(async()=>{window.dispatchEvent(event(target));});
 expect(request).not.toHaveBeenCalled();
 expect(target.postMessage).toHaveBeenCalledWith(expect.objectContaining({error:expect.stringContaining('Sign in')}),location.origin);
});
it('opens sign-in on the estimate quota response and preserves the attempted inputs', async () => {
 const onRequireSignIn = vi.fn();
 render(<BidWorkspace enabled={false} onRequireSignIn={onRequireSignIn} />);
 const source = { postMessage: vi.fn() };
 Object.defineProperty(screen.getByTitle('Early bid assessment workspace'), 'contentWindow', { value: source });
 const payload = { input: { county: 'wa-kitsap', parcel: '1224310', project: { type: 'adu' } }, label: 'Selected parcel' };
 requestLive.mockRejectedValue(Object.assign(new Error('Guest estimate limit reached'), { status: 429 }));
 await act(async () => window.dispatchEvent(new MessageEvent('message', {
  origin: location.origin,
  source: source as unknown as Window,
  data: { channel: 'davapprove-bids', requestId: 'estimate-6', operation: 'estimate', payload },
 })));
 expect(requestLive).toHaveBeenCalledWith('/bid-estimates', 'POST', payload.input, expect.any(AbortSignal), false);
 expect(onRequireSignIn).toHaveBeenCalledWith('limit');
 expect(JSON.parse(sessionStorage.getItem('davapprove.pending-bid')!)).toEqual(payload);
});
