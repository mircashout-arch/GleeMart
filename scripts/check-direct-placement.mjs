import assert from 'node:assert/strict';
import { Collection } from 'discord.js';
import { directTicketPanel, positionDirectTicket } from '../src/services/gleemart/directTicketPlacement.js';

const panel = { id:'1', type:0, name:'🎫・direct-eats-ticket', parentId:'category', position:2 };
const old = { ...panel, id:'2', name:'old-panel' };
const cache = new Collection([['1',panel],['2',old]]);
const interaction = {guild:{channels:{cache}},channel:old,channelId:'2'};
assert.equal(directTicketPanel(interaction,{ticketPanelChannelId:'2'}),panel);
panel.name='renamed';
assert.equal(directTicketPanel(interaction,{ticketPanelChannelId:'1'}),panel);
for (const [position,expected] of [[6,3],[1,2],[3,null]]) {
  let moved=null;
  await positionDirectTicket({parentId:'category',position,setPosition:p=>{moved=p;}},panel);
  assert.equal(moved,expected);
}
let preserved=false;
await positionDirectTicket({parentId:'category',position:3,async setParent(id,options){
  assert.equal(id,null);
  preserved=options.lockPermissions===false;
  return this;
}}, {...panel,parentId:null});
assert.ok(preserved);
console.log('Direct Eats placement checks passed');
