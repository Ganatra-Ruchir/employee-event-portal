import "server-only";
/** The portal's own mailbox, used by every company that hasn't connected one. */
export const PORTAL_CONNECTION="primary";
export const connectionId=(organizationId:string|null)=>organizationId?"org:"+organizationId:PORTAL_CONNECTION;
/**
 * The connection that must send job `j`. A company with its own mailbox always uses it, even while it needs
 * reconnecting, so an email never goes out from an unexpected address.
 */
export const JOB_CONNECTION="CASE WHEN j.kind='test' THEN COALESCE(j.connection_id,'primary') ELSE COALESCE((SELECT own.id FROM google_mail_connection own JOIN events ev ON ev.organization_id=own.organization_id WHERE ev.id=COALESCE(j.event_id,(SELECT event_id FROM speaker_invitations WHERE id=j.invitation_id))),'primary') END";
export type Connection={id:string;organization_id:string|null;encrypted_refresh_token:string;account_email:string|null;needs_reconnect:boolean};
/** The daily limit belongs to the address, wherever it is connected. */
export const senderKey=(c:Pick<Connection,"id"|"account_email">)=>c.account_email||c.id;
