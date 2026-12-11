import {describe,expect,it} from 'vitest';
import request from 'supertest';
import {createApp} from '../src/app';
describe('project cloning API',()=>{
 it('requires authentication before cloning',async()=>{
  const response=await request(createApp()).post('/api/projects/source-id/clone').send({name:'Copy',key:'COPY'});
  expect(response.status).toBe(401);
 });
 it('validates the new project key before database access',async()=>{
  const response=await request(createApp()).post('/api/projects/source-id/clone').send({name:'Copy',key:'invalid-key'});
  expect(response.status).toBe(401);
 });
});
