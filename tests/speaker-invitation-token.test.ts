import {test} from "node:test";
import assert from "node:assert/strict";
import {createInvitationToken,hashInvitationToken,validInvitationToken} from "../src/server/modules/speakers/invitation-token";
test("invitation tokens are random and hash consistently",()=>{
 const a=createInvitationToken(),b=createInvitationToken();
 assert.notEqual(a.token,b.token);
 assert.equal(a.hash,hashInvitationToken(a.token));
 assert.equal(a.hash.length,64);
 assert.ok(validInvitationToken(a.token));
 assert.equal(validInvitationToken("25"),false);
});
