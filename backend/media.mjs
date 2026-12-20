// Preparation only. No Lambda route, IAM grants or browser capture until plan approval.
import {
  CreateMeetingCommand,
  CreateAttendeeCommand,
  DeleteMeetingCommand,
  DeleteAttendeeCommand,
} from "@aws-sdk/client-chime-sdk-meetings";
import { createHash } from "node:crypto";
import { Rejection } from "./rooms.mjs";

export function media(client, mediaRegion) {
  function check(room, sub) {
    if (
      !room ||
      room.ttl <= Date.now() / 1000 ||
      !room.members.some((m) => m.id === sub)
    )
      throw new Rejection("Membership required");
  }
  // Caller supplies a fresh server-side room record and authenticated Cognito sub.
  return {
    async start(room, sub) {
      check(room, sub);
      if (room.members[0].id !== sub) throw new Rejection("Host required");
      const key = createHash("sha256")
        .update(room.pk + ":" + (room.callGeneration || 0))
        .digest("hex");
      const { Meeting } = await client.send(
        new CreateMeetingCommand({
          ClientRequestToken: key,
          ExternalMeetingId: key,
          MediaRegion: mediaRegion,
          MeetingFeatures: {
            Attendee: { MaxCount: 6 },
            Video: { MaxResolution: "HD" },
            Content: { MaxResolution: "None" },
          },
        }),
      );
      return Meeting;
    },
    async attend(room, sub) {
      check(room, sub);
      if (!room.meeting?.MeetingId) throw new Rejection("No meeting");
      const { Attendee } = await client.send(
        new CreateAttendeeCommand({
          MeetingId: room.meeting.MeetingId,
          ExternalUserId: sub,
        }),
      );
      return { Meeting: room.meeting, Attendee };
    },
    async remove(MeetingId, AttendeeId) {
      await client.send(new DeleteAttendeeCommand({ MeetingId, AttendeeId }));
    },
    async end(MeetingId) {
      await client.send(new DeleteMeetingCommand({ MeetingId }));
    },
  };
}
