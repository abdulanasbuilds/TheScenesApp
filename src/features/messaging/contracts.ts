/**
 * Community direct-messaging contracts.
 *
 * Direct messages currently live in a local sandbox so the conversation workflow can be
 * demonstrated and tested before a server-side message store exists. Nothing here sends a real
 * message to another person and no notification is delivered.
 */

export type MessageAuthor = "me" | "them";

export type DirectMessage = {
  id: string;
  author: MessageAuthor;
  body: string;
  sentAt: string;
};

export type Conversation = {
  id: string;
  participantName: string;
  participantHandle: string;
  participantRole: string;
  online: boolean;
  unread: number;
  updatedAt: string;
  messages: DirectMessage[];
};

export type MessagingState = {
  conversations: Conversation[];
};
