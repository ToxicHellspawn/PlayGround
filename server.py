#!/usr/bin/env python3
"""Arcana Table server.

Serves the static table and a tiny dependency-free WebSocket relay used for
online rooms. Rooms hold at most four planeswalkers; the host's browser keeps
the authoritative game state and streams snapshots through this relay.
"""

import base64
import hashlib
import json
import os
import secrets
import struct
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
MAX_MESSAGE = 16 * 1024 * 1024
ROOM_LIMIT = 4
ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

ROOMS = {}
ROOMS_LOCK = threading.RLock()


def log(*parts):
    print("[arcana]", *parts, flush=True)


class Peer:
    def __init__(self, handler):
        self.handler = handler
        self.id = secrets.token_urlsafe(9)
        self.name = "Planeswalker"
        self.deck_name = "Demo deck"
        self.deck = None
        self.seat = None
        self.room_code = None
        self.ready = False
        self.send_lock = threading.Lock()

    def write_frame(self, opcode, payload):
        header = bytearray([0x80 | opcode])
        size = len(payload)
        if size < 126:
            header.append(size)
        elif size < 65536:
            header.append(126)
            header.extend(struct.pack(">H", size))
        else:
            header.append(127)
            header.extend(struct.pack(">Q", size))
        with self.send_lock:
            self.handler.wfile.write(bytes(header) + payload)
            self.handler.wfile.flush()

    def send(self, message):
        try:
            self.write_frame(0x1, json.dumps(message, separators=(",", ":")).encode("utf-8"))
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass


def room_for(peer):
    with ROOMS_LOCK:
        return ROOMS.get(peer.room_code) if peer.room_code else None


def public_member(peer, room):
    return {
        "id": peer.id,
        "name": peer.name,
        "seat": peer.seat,
        "deckName": peer.deck_name,
        "ready": peer.ready,
        "isHost": room["host"] == peer.id,
        "connected": True,
        "deck": peer.deck,
    }


def members_payload(room):
    return [public_member(peer, room) for peer in sorted(room["members"], key=lambda p: p.seat if p.seat is not None else 9)]


def broadcast(room, message, exclude=None):
    for peer in list(room["members"]):
        if peer is exclude:
            continue
        peer.send(message)


def broadcast_members(room):
    broadcast(room, {
        "t": "members",
        "code": room["code"],
        "host": room["host"],
        "started": room["started"],
        "members": members_payload(room),
    })


def make_code():
    for _ in range(500):
        code = "".join(secrets.choice(ROOM_CHARS) for _ in range(4))
        if code not in ROOMS:
            return code
    raise RuntimeError("No room codes available")


def leave_room(peer, announce=True):
    with ROOMS_LOCK:
        room = ROOMS.get(peer.room_code) if peer.room_code else None
        if not room:
            peer.room_code = None
            peer.seat = None
            return
        if peer in room["members"]:
            room["members"].remove(peer)
        peer.room_code = None
        peer.seat = None
        peer.ready = False
        if not room["members"]:
            ROOMS.pop(room["code"], None)
            log("room", room["code"], "closed")
            return
        if room["host"] == peer.id:
            room["host"] = room["members"][0].id
            log("room", room["code"], "host moved to", room["host"])
        if announce:
            broadcast(room, {"t": "system", "text": f"{peer.name} left the room."})
            broadcast_members(room)


def handle_message(peer, raw):
    try:
        message = json.loads(raw)
    except (ValueError, UnicodeDecodeError):
        return
    if not isinstance(message, dict):
        return
    kind = message.get("t")

    if kind in ("create", "join"):
        name = str(message.get("name") or "Planeswalker").strip()[:24] or "Planeswalker"
        deck_name = str(message.get("deckName") or "Demo deck").strip()[:48] or "Demo deck"
        peer.name = name
        peer.deck_name = deck_name
        leave_room(peer, announce=False)
        with ROOMS_LOCK:
            if kind == "create":
                code = make_code()
                room = {"code": code, "host": peer.id, "members": [peer], "started": False, "created": 0}
                peer.seat = 0
                ROOMS[code] = room
                peer.room_code = code
                peer.ready = True
                log("room", code, "created by", name)
                peer.send({
                    "t": "joined",
                    "code": code,
                    "seat": peer.seat,
                    "clientId": peer.id,
                    "host": room["host"],
                    "isHost": True,
                    "members": members_payload(room),
                })
                broadcast_members(room)
                return
            code = str(message.get("code") or "").strip().upper()
            room = ROOMS.get(code)
            if not room:
                peer.send({"t": "error", "message": "That room code does not exist. Check it and try again."})
                return
            if room["started"]:
                peer.send({"t": "error", "message": "That table has already started."})
                return
            if len(room["members"]) >= ROOM_LIMIT:
                peer.send({"t": "error", "message": "That table is full (four planeswalkers)."})
                return
            used = {member.seat for member in room["members"]}
            seat = next((index for index in range(ROOM_LIMIT) if index not in used), None)
            if seat is None:
                peer.send({"t": "error", "message": "That table is full."})
                return
            peer.seat = seat
            peer.room_code = code
            peer.ready = False
            room["members"].append(peer)
            log("room", code, "joined by", name, "seat", seat)
            peer.send({
                "t": "joined",
                "code": code,
                "seat": seat,
                "clientId": peer.id,
                "host": room["host"],
                "isHost": room["host"] == peer.id,
                "members": members_payload(room),
            })
            broadcast(room, {"t": "system", "text": f"{name} joined the table."}, exclude=peer)
            broadcast_members(room)
            return

    room = room_for(peer)
    if not room:
        peer.send({"t": "error", "message": "You are not in a room."})
        return

    if kind == "profile":
        peer.name = str(message.get("name") or peer.name).strip()[:24] or peer.name
        peer.deck_name = str(message.get("deckName") or peer.deck_name).strip()[:48] or peer.deck_name
        deck = message.get("deck")
        if isinstance(deck, dict):
            peer.deck = deck
        peer.ready = bool(message.get("ready"))
        broadcast_members(room)
        return

    if kind == "start":
        if room["host"] != peer.id:
            peer.send({"t": "error", "message": "Only the host can start the table."})
            return
        if len(room["members"]) < 1:
            return
        room["started"] = True
        log("room", room["code"], "started with", len(room["members"]), "human(s)")
        broadcast(room, {
            "t": "started",
            "code": room["code"],
            "state": message.get("state"),
            "from": peer.id,
            "members": members_payload(room),
        })
        return

    if kind == "state":
        if not room["started"]:
            return
        broadcast(room, {
            "t": "state",
            "state": message.get("state"),
            "from": peer.id,
            "seat": peer.seat,
            "rev": message.get("rev"),
        }, exclude=peer)
        return

    if kind == "chat":
        text = str(message.get("text") or "").strip()[:280]
        if not text:
            return
        broadcast(room, {"t": "chat", "name": peer.name, "seat": peer.seat, "text": text, "time": message.get("time")})
        return

    if kind == "leave":
        leave_room(peer)
        peer.send({"t": "left"})
        return


class ArcanaHandler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "ArcanaTable/1.0"

    def __init__(self, *args, directory=None, **kwargs):
        super().__init__(*args, directory=directory, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def log_message(self, fmt, *args):
        if self.path.startswith("/ws"):
            return
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def do_GET(self):
        parsed = urlsplit(self.path)
        if parsed.path == "/ws":
            self.upgrade_websocket()
            return
        self.path = parsed.path
        if parsed.query:
            self.path += "?" + parsed.query
        super().do_GET()

    def upgrade_websocket(self):
        key = self.headers.get("Sec-WebSocket-Key")
        if not key:
            self.send_error(400, "Missing WebSocket key")
            return
        accept = base64.b64encode(hashlib.sha1((key + WS_GUID).encode("ascii")).digest()).decode("ascii")
        self.send_response(101, "Switching Protocols")
        self.send_header("Upgrade", "websocket")
        self.send_header("Connection", "Upgrade")
        self.send_header("Sec-WebSocket-Accept", accept)
        self.end_headers()
        self.wfile.flush()
        self.close_connection = True
        peer = Peer(self)
        log("ws connected", peer.id[:8])
        try:
            self.read_loop(peer)
        except (ConnectionResetError, BrokenPipeError, OSError, ValueError):
            pass
        finally:
            leave_room(peer)
            log("ws closed", peer.id[:8])

    def read_exact(self, count):
        chunks = []
        remaining = count
        while remaining > 0:
            chunk = self.rfile.read(remaining)
            if not chunk:
                raise ConnectionResetError("socket closed")
            chunks.append(chunk)
            remaining -= len(chunk)
        return b"".join(chunks)

    def read_loop(self, peer):
        fragmented = bytearray()
        fragment_opcode = None
        while True:
            first = self.read_exact(2)
            fin = bool(first[0] & 0x80)
            opcode = first[0] & 0x0F
            masked = bool(first[1] & 0x80)
            length = first[1] & 0x7F
            if length == 126:
                length = struct.unpack(">H", self.read_exact(2))[0]
            elif length == 127:
                length = struct.unpack(">Q", self.read_exact(8))[0]
            if length > MAX_MESSAGE:
                self.close_websocket(peer, 1009, "Message too large")
                return
            mask = self.read_exact(4) if masked else b"\x00\x00\x00\x00"
            payload = bytearray(self.read_exact(length)) if length else bytearray()
            if masked:
                for index in range(length):
                    payload[index] ^= mask[index % 4]

            if opcode == 0x8:
                self.close_websocket(peer, 1000, "Bye")
                return
            if opcode == 0x9:
                peer.write_frame(0xA, bytes(payload))
                continue
            if opcode == 0xA:
                continue

            if opcode in (0x1, 0x2):
                fragmented = bytearray(payload)
                fragment_opcode = opcode
            elif opcode == 0x0 and fragment_opcode is not None:
                fragmented.extend(payload)
            else:
                continue

            if fin:
                if fragment_opcode == 0x1:
                    handle_message(peer, fragmented.decode("utf-8", "replace"))
                fragmented = bytearray()
                fragment_opcode = None

    def close_websocket(self, peer, code, reason):
        try:
            payload = struct.pack(">H", code) + reason.encode("utf-8")[:100]
            peer.write_frame(0x8, payload)
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get("PORT", "3000"))
    directory = sys.argv[2] if len(sys.argv) > 2 else os.path.dirname(os.path.abspath(__file__))
    handler = lambda *args, **kwargs: ArcanaHandler(*args, directory=directory, **kwargs)
    server = ThreadingHTTPServer(("0.0.0.0", port), handler)
    server.daemon_threads = True
    log(f"serving {directory} on http://localhost:{port} (WebSocket: /ws)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
