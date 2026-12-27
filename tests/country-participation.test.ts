import assert from 'node:assert/strict';
import {test} from 'node:test';
import {countryParticipationMetrics as metric} from '../src/lib/insights/country-participation';
import type {PortalEvent} from '../src/lib/portal-model';
test('country metrics distinguish verified participation, eligible dates and state scope',()=>{
const now=Date.parse('2026-12-27T00:00:00Z');
const states=[{id:'gj',name:'Gujarat'},{id:'mh',name:'Maharashtra'},{id:'rj',name:'Rajasthan'}];
const employees=[{user_id:'a',level:'employee',state_id:'gj'},{user_id:'b',level:'employee',state_id:'mh'},{user_id:'c',level:'employee',state_id:'rj'},{user_id:'d',level:'employee',state_id:'gj'},{user_id:'admin',level:'state_admin',state_id:'gj'}];
const event=(id:string,stateId:string|undefined,status:PortalEvent['status']='published',endsAt='2026-12-01T00:00:00Z')=>({id,stateId,status,endsAt} as PortalEvent);
const events=[...Array.from({length:5},(_,i)=>event('gj'+i,'gj')),...Array.from({length:6},(_,i)=>event('mh'+i,'mh')),event('future','rj','published','2027-01-01T00:00:00Z'),event('draft','gj','draft'),event('cancel','gj','cancelled'),event('other','outside')];
const mark=(user_id:string,event_id:string,attendance_status:string,volunteer_minutes:number)=>({user_id,event_id,attendance_status,volunteer_minutes});
const attendance=[mark('a','gj0','present',90),mark('a','gj0','present',90),mark('a','gj1','absent',100),mark('b','mh0','present',60),mark('b','mh1','unmarked',20),mark('d','gj2','present',120),mark('admin','gj0','present',999),mark('c','future','present',120),mark('a','cancel','present',100),mark('outside','gj0','present',600)];
const result=metric(states,employees,events,attendance,now);
assert.equal(result.states,3);assert.equal(result.employees,4);assert.equal(result.activeEmployees,2);assert.equal(result.totalEvents,12);
assert.deepEqual(result.rows.map(r=>[r.id,r.events,r.attendees,r.hours]),[['gj',5,2,3.5],['mh',6,1,1],['rj',1,0,0]]);
const shared=metric(states,employees,[event('shared',undefined)], [mark('b','shared','present',30)],now);
assert.equal(shared.totalEvents,1);assert.equal(shared.activeEmployees,1);assert.equal(shared.rows.find(r=>r.id==='__countrywide__')?.events,1);assert.equal(shared.rows.find(r=>r.id==='mh')?.hours,.5);
const noEvents=metric(states,employees,[],[],now);assert.equal(noEvents.activeEmployees,0);
});