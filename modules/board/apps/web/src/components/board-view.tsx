import { useState, useEffect } from "react";
import { useParams, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { useSSE } from "@/hooks/use-sse";
import { query } from "@/api/client";
import type { Board } from "@module-board/shared/board";
import type { Element as BoardElement } from "@module-board/shared/element";
import type { TmpElement } from "@module-board/shared/tmp-element";
import type { TmpBoard } from "@module-board/shared/tmp-board";

export function BoardView() {
  const { orgSlug, boardId } = useParams({ strict: false });
  const navigate = useNavigate();
  const { user } = useAuth();
  const org = user?.organizations?.find((o) => o.slug === orgSlug);

  const [board, setBoard] = useState<Board | null>(null);
  const [elements, setElements] = useState<BoardElement[]>([]);
  const [tmpData, setTmpData] = useState<Record<string, TmpElement>>({});
  const [tmpBoardData, setTmpBoardData] = useState<Record<string, TmpBoard>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!org) return;
    query
      .get(`api/orgs/${org.id}/boards/${boardId}/view`)
      .json<{
        board: Board;
        elements: BoardElement[];
        tmpData: Record<string, TmpElement>;
        tmpBoardData: Record<string, TmpBoard>;
      }>()
      .then((res) => {
        setBoard(res.board);
        setElements(res.elements);
        setTmpData(res.tmpData);
        setTmpBoardData(res.tmpBoardData);
      })
      .catch((err: { response?: Response }) =>
        setError(err.response?.status === 404 ? "Board not found" : "Could not load board"),
      );
  }, [org, boardId]);

  useSSE(org?.id, boardId, {
    "layout.changed": () => {
      if (!org) return;
      query
        .get(`api/orgs/${org.id}/boards/${boardId}/view`)
        .json<{ board: Board; elements: BoardElement[] }>()
        .then((res) => {
          setBoard(res.board);
          setElements(res.elements);
        });
    },
    "board.updated": () => {
      if (!org) return;
      query
        .get(`api/orgs/${org.id}/boards/${boardId}/view`)
        .json<{ board: Board }>()
        .then((res) => setBoard(res.board));
    },
    "tmp.updated": (data: unknown) => {
      const d = data as { slug: string; text?: string; color?: string; image?: string };
      setTmpData((prev) => ({
        ...prev,
        [d.slug]: { ...prev[d.slug], ...d, orgId: org?.id || "" },
      }));
    },
    "board_tmp.updated": (data: unknown) => {
      const d = data as { slug: string; color?: string; image?: string };
      setTmpBoardData((prev) => ({
        ...prev,
        [d.slug]: { ...prev[d.slug], ...d, orgId: org?.id || "" },
      }));
    },
  });

  const message = !org ? "Organization not found" : error;
  if (message) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        {message}
      </div>
    );
  }
  if (!board || !org) return null;

  const tmpBoard = board.slug ? tmpBoardData[board.slug] : undefined;
  const boardColor = tmpBoard?.color ?? board.color;
  const boardImage = tmpBoard?.image ?? board.image;
  const boardFit = board.objectFit || "cover";
  const boardPos = board.objectPosition || "center";
  const boardBg = boardColor ? boardColor : "#0f0f0f";

  const boardIsVideo = boardImage && /\.(mp4|webm|ogg)$/i.test(boardImage);


  const onElementClick = (el: BoardElement) => {
    if (el.type === "switch" && el.targetBoardId) {
      navigate({ to: "/o/$orgSlug/board/$boardId", params: { orgSlug: orgSlug!, boardId: el.targetBoardId } });
      return;
    }
    query.post(`api/orgs/${org.id}/boards/${board.id}/click`, {
      json: { id: el.id, slug: el.slug || "", type: el.type, text: el.text },
    });
  };

  const elementStyles = elements
    .filter((el) => el.customCss)
    .map((el) => el.customCss!.replace(/:self/g, `#el-${el.id}`))
    .join("\n");

  return (
    <>
      <style>{`
        * { margin: 0; padding: 0; box-sizing: border-box; }
        html, body, #root { width: 100dvw; height: 100dvh; overflow: hidden; }
        ${board.customCss || ""}
        ${elementStyles}
      `}</style>
      <div
        className="relative"
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${board.width}, 1fr)`,
          gridTemplateRows: `repeat(${board.height}, 1fr)`,
          gap: "4px",
          width: "100dvw",
          height: "100dvh",
          padding: "4px",
          background: boardBg,
        }}
      >
        {boardImage &&
          (boardIsVideo ? (
            <video
              src={boardImage}
              className="absolute inset-0 w-full h-full z-0 pointer-events-none"
              style={{ objectFit: boardFit as never, objectPosition: boardPos }}
              autoPlay
              loop
              muted
              playsInline
            />
          ) : (
            <img
              src={boardImage}
              alt=""
              className="absolute inset-0 w-full h-full z-0 pointer-events-none"
              style={{ objectFit: boardFit as never, objectPosition: boardPos }}
            />
          ))}

        {elements.map((el) => {
          const tmp = el.slug ? tmpData[el.slug] : undefined;
          const text = tmp?.text ?? el.text;
          const color = tmp?.color ?? el.color;
          const image = tmp?.image ?? el.image;
          const isClickable = el.type === "switch" || (el.type === "button" && org?.role !== "viewer");
          const isVideo = image && /\.(mp4|webm|ogg)$/i.test(image);
          const fit = el.objectFit || "cover";
          const pos = el.objectPosition || "center";

          return (
            <div
              key={el.id}
              id={`el-${el.id}`}
              className={`grid-btn rounded-md relative flex flex-col items-center justify-center ring-1 ring-inset ring-white/10 min-h-0 overflow-hidden select-none transition-all ${
                isClickable ? "cursor-pointer active:scale-95 active:brightness-90" : ""
              }`}
              style={{
                gridColumn: `${el.columnStart + 1} / ${el.columnEnd + 1}`,
                gridRow: `${el.rowStart + 1} / ${el.rowEnd + 1}`,
                background: color || undefined,
              }}
              data-slug={el.slug || undefined}
              onClick={isClickable ? () => onElementClick(el) : undefined}
            >
              {image &&
                (isVideo ? (
                  <video
                    src={image}
                    className="absolute inset-0 w-full h-full"
                    style={{ objectFit: fit as never, objectPosition: pos }}
                    autoPlay
                    loop
                    muted
                    playsInline
                  />
                ) : (
                  <img
                    src={image}
                    alt=""
                    className="absolute inset-0 w-full h-full"
                    style={{ objectFit: fit as never, objectPosition: pos }}
                    loading="lazy"
                  />
                ))}
              {image && <div className="absolute inset-0 bg-black/40 z-[1]" />}
              <span className="btn-label relative z-10 whitespace-pre-line text-center font-semibold text-white drop-shadow-lg pointer-events-none">
                {text}
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}
