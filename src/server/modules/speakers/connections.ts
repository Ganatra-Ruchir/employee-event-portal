import "server-only";
export const connectionId=(organizationId:string)=>"org:"+organizationId;
/**
 * A company's mailbox (`own`) may send only while it is the address of that company's active handler. Changing or
 * suspending the handler, or changing their email, therefore stops it at once and the emails wait.
 */
export const USABLE="EXISTS (SELECT 1 FROM organizations ho JOIN users h ON h.id=ho.mail_handler_id AND h.organization_id=ho.id WHERE ho.id=own.organization_id AND h.role='company_admin' AND h.status='active' AND h.email=own.account_email)";
/** The connection that must send job `j`, or 'none' while its company has no usable mailbox. */
export const JOB_CONNECTION="CASE WHEN j.kind='test' THEN COALESCE(j.connection_id,'none') ELSE COALESCE((SELECT own.id FROM google_mail_connection own JOIN events ev ON ev.organization_id=own.organization_id WHERE ev.id=COALESCE(j.event_id,(SELECT event_id FROM speaker_invitations WHERE id=j.invitation_id)) AND "+USABLE+"),'none') END";
export type Connection={id:string;organization_id:string|null;encrypted_refresh_token:string;account_email:string|null;needs_reconnect:boolean};
/** The daily limit belongs to the address, wherever it is connected. */
export const senderKey=(c:Pick<Connection,"id"|"account_email">)=>c.account_email||c.id;
