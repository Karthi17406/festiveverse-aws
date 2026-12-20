import { createPortal } from "react-dom";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Camera } from "lucide-react";
import type { RootState } from "@react-three/fiber";
import { post } from "../rooms/useRooms";
import { type Live } from "../clubs/Floor";
import {
  type Participant,
  type Lens,
  defaults,
  renderPhoto,
  cameraFeed,
  decorate,
  filters,
  download,
  png,
} from "./render";
import { type Memory, Memories, warning, photoRequest } from "./Memories";
import { trackDance } from "./motion";

type Shot = { key: string; at: number; people: Participant[] };
type Session = Shot & { owner: string; declined: string[] };
type Snapshot = {
  session: Session | null;
  instant: string[];
  items: Memory[];
  now: number;
};
type Frame = Shot & { image: HTMLCanvasElement };
type Props = {
  club: string;
  id: string;
  host: boolean;
  live: Live;
  name: string;
  stage: RefObject<RootState | null>;
};
function Review({
  frame,
  club,
  name,
  retake,
  saved,
}: {
  frame: Frame;
  club: string;
  name: string;
  retake: () => void;
  saved: () => void;
}) {
  const [style, choose] = useState<keyof typeof filters>("Original"),
    [border, trim] = useState(false),
    [date, stamp] = useState(false),
    [room, title] = useState(false),
    [caption, write] = useState(""),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const edited = useRef(frame.image);
  const faces = frame.people.some((p) => p.face);
  useEffect(() => {
    edited.current = decorate(
      frame.image,
      style,
      border,
      [room ? name : "", date ? new Date(frame.at).toLocaleDateString() : ""]
        .filter(Boolean)
        .join(" · "),
    );
    ref.current?.replaceChildren(edited.current);
  }, [frame, style, border, room, date, name]);
  async function save() {
    wait(true);
    try {
      const original = await png(frame.image),
        styled = await png(edited.current);
      const body = new Blob([
        JSON.stringify({
          club,
          key: frame.key,
          caption,
          split: original.size,
        }) + "\n",
        original,
        styled,
      ]);
      await photoRequest("photo", body);
      saved();
    } catch (e) {
      warn(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="photoPrint" ref={ref} />
      <small>
        {frame.image.width} × {frame.image.height} ·{" "}
        {frame.people.map((p) => p.name).join(", ")}
      </small>
      <div className="effects">
        {Object.keys(filters).map((f) => (
          <button
            key={f}
            aria-pressed={style === f}
            onClick={() => choose(f as keyof typeof filters)}
          >
            {f}
          </button>
        ))}
      </div>
      <div className="effects">
        <label>
          <input
            type="checkbox"
            checked={border}
            onChange={() => trim(!border)}
          />
          Festive border
        </label>
        <label>
          <input type="checkbox" checked={date} onChange={() => stamp(!date)} />
          Date stamp
        </label>
        <label>
          <input type="checkbox" checked={room} onChange={() => title(!room)} />
          Room name
        </label>
      </div>
      <input
        aria-label="Photo caption"
        placeholder="Add a caption"
        maxLength={140}
        value={caption}
        onChange={(e) => write(e.target.value)}
      />
      <p>
        {faces
          ? "Only the photographer and live-face participants can review this draft. All live faces must approve before sharing. "
          : ""}
        {warning}
      </p>
      <div className="effects">
        <button disabled={busy} onClick={retake}>
          Retake
        </button>
        {!faces && (
          <button
            onClick={() =>
              png(edited.current)
                .then((b) => download(b, "Aurora"))
                .catch((e) => warn(e.message))
            }
          >
            Download PNG
          </button>
        )}
        <button className="accent" disabled={busy} onClick={save}>
          {faces ? "Send for approval" : "Save to Memories"}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export function Booth({ club, id, host, live, name, stage }: Props) {
  const [data, set] = useState<Snapshot>(),
    [open, show] = useState(false),
    [gallery, browse] = useState(false),
    [shot, review] = useState<Frame>(),
    [lens, adjust] = useState<Lens>(defaults),
    [error, warn] = useState(""),
    [problem, note] = useState(""),
    [flash, indicate] = useState(false),
    [seconds, duration] = useState(5),
    [remaining, count] = useState(0),
    [tracking, track] = useState(false),
    [motion, status] = useState(""),
    [busy, wait] = useState(false);
  const preview = useRef<HTMLCanvasElement>(null),
    offset = useRef(0),
    sequence = useRef(0),
    fired = useRef(""),
    alive = useRef(true);
  const session = data?.session,
    owner = session?.owner === id,
    me = session?.people.find((p) => p.id === id);
  useEffect(() => {
    const marker = stage.current?.scene.getObjectByName("gather");
    if (marker) marker.visible = !!session;
    return () => {
      if (marker) marker.visible = false;
    };
  }, [session, stage]);
  const instant = data?.instant.includes(id);
  const approvals = data?.items.some(
    (m) => !m.published && m.faces.includes(id) && !m.approved.includes(id),
  );
  const refresh = useCallback(async () => {
    const seq = ++sequence.current,
      t = Date.now();
    try {
      const result: Snapshot = await post("photo", { club, action: "state" });
      if (seq !== sequence.current || !alive.current) return;
      offset.current = result.now - (Date.now() + t) / 2;
      set(result);
    } catch {
      if (seq === sequence.current) set(undefined);
    }
  }, [club]);
  useEffect(() => {
    alive.current = true;
    let timeout = 0;
    const listen = (e: MessageEvent) => {
      const msg = JSON.parse(e.data);
      if (msg.photos || msg.online) void refresh();
      if (msg.flash) {
        indicate(true);
        clearTimeout(timeout);
        timeout = window.setTimeout(() => indicate(false), 1400);
      }
    };
    live.socket?.addEventListener("message", listen);
    void refresh();
    const timer = setInterval(refresh, 2500);
    return () => {
      alive.current = false;
      clearTimeout(timeout);
      clearInterval(timer);
      live.socket?.removeEventListener("message", listen);
    };
  }, [live.socket, refresh]);
  useEffect(() => {
    if (!tracking) return;
    const control = new AbortController();
    status("Loading local motion tracker…");
    void trackDance(id, live, status, control.signal).catch(() => {
      status("Tracking unavailable on this device");
      track(false);
    });
    return () => control.abort();
  }, [tracking, id]);
  const livePeople = (): Participant[] =>
    session?.people ??
    [...new Set([id, ...(data?.instant || [])])].map((uid) => ({
      id: uid,
      name: uid,
      face: false,
      align: false,
    }));
  useEffect(() => {
    if (!open || shot || !data || !preview.current || (session && !owner))
      return;
    const canvas = preview.current;
    const draw = () => {
      if (!stage.current) return;
      try {
        const image = renderPhoto(stage.current, livePeople(), lens, 512);
        canvas.getContext("2d")!.drawImage(image, 0, 0);
        note("");
      } catch (e) {
        canvas.getContext("2d")!.clearRect(0, 0, 512, 288);
        note(e instanceof Error ? e.message : "Preview blocked");
      }
    };
    draw();
    const interval = setInterval(draw, 160);
    return () => {
      clearInterval(interval);
      canvas.getContext("2d")!.clearRect(0, 0, 512, 288);
    };
  }, [open, shot, data, lens]);
  async function action(action: string, fields: object = {}) {
    wait(true);
    warn("");
    try {
      const result = await post("photo", {
        action,
        club,
        key: session?.key,
        ...fields,
      });
      if (!alive.current) return;
      if (action === "instant" || action === "shutter") {
        if (!stage.current) throw Error("Wait for the dance floor");
        const width =
          stage.current.gl.capabilities.maxTextureSize >= 2560 ? 2560 : 1280;
        let image;
        try {
          image = renderPhoto(stage.current, result.people, lens, width);
        } catch {
          image = renderPhoto(stage.current, result.people, lens, 1280);
        }
        review({ ...result, image });
        show(true);
      }
      if (action === "start" || action === "accept") {
        show(true);
        review(undefined);
      }
      if (action === "decline" || action === "cancel") show(false);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Please retry");
    } finally {
      wait(false);
      void refresh();
    }
  }
  useEffect(() => {
    if (!session?.at) return;
    function update() {
      if (!session) return;
      const ms = session.at - Date.now() - offset.current;
      count(Math.max(0, Math.ceil(ms / 1000)));
      if (ms <= -40 && ms > -3000 && owner && fired.current !== session.key) {
        fired.current = session.key;
        void action("shutter");
      }
    }
    update();
    const timer = setInterval(update, 50);
    return () => clearInterval(timer);
  }, [session, lens]);
  const invite =
    session && !me && !session.at && !session.declined.includes(id);
  const active = live.socket?.readyState === 1 && !!data;
  const controls = (!session || owner) && !shot;
  const accept = (face: boolean, align: boolean) =>
    action("accept", { face, align });
  return (
    <>
      <button
        className="cameraButton"
        aria-label="Photo Mode"
        title="Photo Mode"
        onClick={() => show(!open)}
      >
        <Camera size={18} />
        {tracking && <small className="trackingLight">Motion</small>}
      </button>
      {gallery && (
        <Memories
          club={club}
          id={id}
          host={host}
          close={() => {
            browse(false);
            void refresh();
          }}
        />
      )}
      {(invite || approvals || flash || session?.at) &&
        createPortal(
          <div className="clubShell photoBanner">
            <aside className="photoNotice" role="status">
              {flash ? (
                "✦ Photo captured"
              ) : session?.at ? (
                <>
                  <strong>{remaining || "Capturing…"}</strong>{" "}
                  {me ? "Hold your pose" : "Photo in progress"}{" "}
                  {me && (
                    <button onClick={() => action("decline")}>Withdraw</button>
                  )}
                </>
              ) : invite ? (
                <>
                  <strong>
                    {session.people[0].name} invited you to a group photo
                  </strong>
                  <small>
                    Join with your avatar only. The photo may be shared in this
                    room or downloaded.
                  </small>
                  <button
                    className="accent"
                    onClick={() => accept(false, false)}
                  >
                    Accept photo
                  </button>
                  <button onClick={() => action("decline")}>Decline</button>
                </>
              ) : (
                <button onClick={() => browse(true)}>
                  Review live-face photo
                </button>
              )}
            </aside>
          </div>,
          document.body,
        )}
      {open && (
        <section
          className="booth"
          role="dialog"
          aria-label="Photo studio"
          onKeyDown={(e) => e.stopPropagation()}
        >
          <div className="clubLine">
            <h2>Photo studio</h2>
            <button onClick={() => browse(true)}>Memories</button>
            <button aria-label="Close photo mode" onClick={() => show(false)}>
              ×
            </button>
          </div>
          {shot ? (
            <Review
              frame={shot}
              club={club}
              name={name}
              retake={() => review(undefined)}
              saved={() => {
                review(undefined);
                browse(true);
                void refresh();
              }}
            />
          ) : (
            <>
              {controls && (
                <>
                  <canvas
                    className="viewfinder"
                    width="512"
                    height="288"
                    ref={preview}
                  />
                  {problem && <small role="alert">{problem}</small>}
                  <div className="lens">
                    {(["yaw", "pitch", "zoom"] as const).map((key, i) => (
                      <label key={key}>
                        {["Rotate", "Angle", "Zoom"][i]}
                        <input
                          type="range"
                          value={lens[key]}
                          min={[-180, 0, 0.55][i]}
                          max={[180, 53, 2.5][i]}
                          step={i === 2 ? 0.05 : 1}
                          disabled={!!session?.at}
                          onChange={(e) =>
                            adjust({ ...lens, [key]: +e.target.value })
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <div className="effects">
                    <button
                      aria-pressed={lens.wide}
                      onClick={() => adjust({ ...lens, wide: !lens.wide })}
                    >
                      Wide angle
                    </button>
                    <button onClick={() => adjust(defaults)}>Auto frame</button>
                  </div>
                </>
              )}
              {!session ? (
                <>
                  <small>
                    Instant photos include your avatar and anyone who opted in.
                    No camera images.
                  </small>
                  <label>
                    <input
                      type="checkbox"
                      disabled={!active}
                      checked={!!instant}
                      onChange={(e) =>
                        live.socket?.send(
                          JSON.stringify({
                            type: "instantOpt",
                            action: e.target.checked,
                          }),
                        )
                      }
                    />{" "}
                    Include my avatar in others’ instant photos until I leave
                  </label>
                  <div className="effects">
                    <button
                      disabled={!active || busy || !!problem}
                      className="accent"
                      onClick={() => action("instant")}
                    >
                      Instant Capture
                    </button>
                    <button
                      disabled={!active || busy}
                      onClick={() => action("start")}
                    >
                      Group Photo
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p>
                    Gather at the glowing ring ·{" "}
                    {session.people.map((p) => p.name).join(", ")}
                  </p>
                  {!session.at && me && (
                    <>
                      <button
                        aria-pressed={me.align}
                        onClick={() => accept(me.face, !me.align)}
                      >
                        Line me up for this photo
                      </button>
                      <p>
                        Live Face uses the center of your enabled call camera in
                        the photographer’s preview and this photo. Keep others
                        out of frame. A private draft requires your approval
                        before sharing.
                      </p>
                      <button
                        aria-pressed={me.face}
                        disabled={!me.face && !cameraFeed(id)}
                        onClick={() => accept(!me.face, me.align)}
                      >
                        {me.face
                          ? "Use cartoon face"
                          : "Allow live face for this photo"}
                      </button>
                    </>
                  )}
                  {owner && !session.at && (
                    <div className="effects">
                      <select
                        aria-label="Countdown"
                        value={seconds}
                        onChange={(e) => duration(+e.target.value)}
                      >
                        {[3, 5, 10].map((n) => (
                          <option key={n} value={n}>
                            {n} seconds
                          </option>
                        ))}
                      </select>
                      <button
                        className="accent"
                        disabled={busy || !active || !!problem}
                        onClick={() => action("countdown", { seconds })}
                      >
                        Capture
                      </button>
                    </div>
                  )}
                  {me && (
                    <button
                      onClick={() => action(owner ? "cancel" : "decline")}
                    >
                      {owner ? "Cancel group" : "Withdraw consent"}
                    </button>
                  )}
                </>
              )}
              <small>{warning}</small>
            </>
          )}
          <label>
            <input
              type="checkbox"
              checked={tracking}
              disabled={!tracking && !cameraFeed(id)}
              onChange={(e) => {
                track(e.target.checked);
                status("");
              }}
            />{" "}
            Track my dance from call video · share joint angles
          </label>
          <small>
            {motion ||
              "Enable your call camera to use live faces or motion tracking."}
          </small>
          {!active && <p>Waiting for a secure connection…</p>}
          {error && <p role="alert">{error}</p>}
        </section>
      )}
    </>
  );
}
