// src/pages/RecruiterPortal.jsx
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { collection, query, where, onSnapshot, doc, updateDoc, getDocs } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  pointerWithin,
  closestCorners,
} from '@dnd-kit/core';
import { Search, LayoutDashboard, GitCompare, Building, Star, Heart, MessageSquare, AtSign, Video, GripVertical, X, Send, Loader2, Shield, Download, Check, CheckCheck, Clock, HelpCircle, ArrowUpDown } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { TutorialModal } from '../components/TutorialModal';
import { EmailVerificationBanner } from '../components/EmailVerificationBanner';
import { VerificationBadge } from '../components/VerificationBadge';
import { AthleteAvatar } from '../components/AthleteAvatar';
import { SUPPORT_EMAIL } from '../config/site';
import { isAthleteVerified, getVerifiedEventAttribution } from '../config/verification';
import { getBestEverMetrics, parsePositiveNumber } from '../utils/bestMetrics';
import {
  getResolvedRushLineScore,
  formatResolvedRushLineScore,
} from '../utils/ratingBenchmarks';
import { resolvePublicScoreVisibility } from '../utils/scoreVisibility';
import { safeHttpUrl } from '../utils/safeUrl';

const displayFont = { fontFamily: "'Inter', sans-serif" };
const VALID_TABS = ['database', 'inbox', 'board', 'interested', 'compare'];
const BOARD_COLUMNS = ['priority', 'interested', 'pass'];

const DatabaseRow = ({ player, bestMetrics, onSelect, boardData, onMoveToBoard, isSelected, onToggleSelect, onMessageClick, onViewRefs }) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `db-${player.id}`,
    data: { playerId: player.id, player, source: 'database' },
  });

  let currentStatus = '';
  if (boardData.priority.includes(player.id)) currentStatus = 'priority';
  else if (boardData.interested.includes(player.id)) currentStatus = 'interested';
  else if (boardData.pass.includes(player.id)) currentStatus = 'pass';

  const best = bestMetrics || getBestEverMetrics(player);
  const resolvedNumericScore = best.numeric?.dnaScore ?? getResolvedRushLineScore(player) ?? 0;
  const isPublicScoreVisible = resolvePublicScoreVisibility(player, resolvedNumericScore);
  const rawTwitter = String(player.twitter || '').trim();
  const twitterHref = rawTwitter && !/^(javascript|data|vbscript):/i.test(rawTwitter)
    ? (/^https?:\/\//i.test(rawTwitter)
        ? safeHttpUrl(rawTwitter)
        : safeHttpUrl(`https://x.com/${rawTwitter.replace(/^@/, '')}`))
    : null;

  return (
    <tr
      ref={setNodeRef}
      className={`hover:bg-slate-50/80 border-b border-slate-50 transition-colors group ${
        isDragging ? 'opacity-40 bg-slate-100' : isSelected ? 'bg-slate-100' : ''
      }`}
    >
      <td className="p-4 md:p-5 text-center"><input type="checkbox" checked={isSelected} onChange={() => onToggleSelect(player.id)} className="w-4 h-4 rounded border-slate-300 text-[#007A99] focus:ring-[#00E5FF] cursor-pointer" /></td>
      <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] p-2.5 sm:p-4 md:p-5 max-w-[165px] sm:max-w-none">
         <div className="flex items-center gap-2 sm:gap-3">
           <button
             type="button"
             {...listeners}
             {...attributes}
             title="Drag to move"
             aria-label={`Drag ${player.name} to board or compare`}
             className="hidden md:inline-flex items-center justify-center w-8 h-9 rounded-xl bg-slate-100 hover:bg-[#132F4C] text-slate-600 hover:text-white border border-slate-200 hover:border-[#007A99] cursor-grab active:cursor-grabbing touch-none shrink-0 transition-colors shadow-xs"
           >
             <GripVertical size={18} strokeWidth={2.25} />
           </button>
           <AthleteAvatar src={player.avatar || player.photo || player.photoUrl} alt={player.name} sizeClass="w-8 h-8 sm:w-10 sm:h-10" className="cursor-pointer hover:border-[#007A99] transition-colors shrink-0" onClick={() => onSelect(player)} />
           <div onClick={() => onSelect(player)} className="cursor-pointer min-w-0">
             <p className="font-extrabold text-slate-900 text-sm group-hover:text-[#007A99] transition-colors truncate" style={displayFont}>{player.name}</p>
             <div className="mt-1">
               <VerificationBadge
                 player={player}
                 eventLabel={getVerifiedEventAttribution(player)}
                 size="sm"
                 variant="shield-compact"
               />
             </div>
             <p className="text-slate-400 text-[10px] font-bold tracking-widest uppercase mt-1 truncate">{player.city}, {player.state}</p>
           </div>
         </div>
      </td>
      <td className="p-4 md:p-5 text-center">
        <span className="font-bold text-lg text-[#007A99] bg-white px-3 py-1 rounded-lg border border-slate-200/80 shadow-xs font-metric tabular-nums">
          {best.dnaScore || '—'}
        </span>
        {best.dnaScore && !isPublicScoreVisible && (
          <span
            data-testid="recruiter-coach-only-score-note"
            className="block mt-1 text-[9px] font-bold uppercase tracking-wider text-slate-500"
            title="This athlete has public score display toggled off. Approved college coaches always see the full score."
          >
            Coach View Only
          </span>
        )}
      </td>
      <td className="p-4 md:p-5 text-center text-sm font-bold text-[#0A192F] font-metric tabular-nums">{player.primaryPos} / {player.gradYear}</td>
      <td className="p-4 md:p-5 text-center text-sm font-semibold font-metric tabular-nums text-[#0A192F]">{best.sprint || '-'}</td>
      <td className="p-4 md:p-5 text-center text-sm font-semibold font-metric tabular-nums text-[#0A192F]">{best.shuttle || '-'}</td>
      <td className="p-4 md:p-5 text-center text-sm font-semibold font-metric tabular-nums text-[#0A192F]">{best.mph || '-'}</td>
      <td className="p-4 md:p-5 text-center text-sm font-semibold font-metric tabular-nums text-[#0A192F]">{best.broad || '-'}</td>
      <td className="p-4 md:p-5 text-center text-sm font-semibold font-metric tabular-nums text-[#0A192F]">
        {best.catching || best.flag ? `${best.catching || '-'} / ${best.flag || '-'}` : '-'}
      </td>
      <td className="p-4 md:p-5 text-center text-sm font-semibold font-metric tabular-nums text-[#475569]">{player.gpa || '-'}</td>
      <td className="p-4 md:p-5 text-center">
         <div className="flex flex-col items-center gap-2 w-full max-w-[120px] mx-auto">
           <button onClick={() => onMessageClick(player)} className="min-h-[44px] bg-[#0A192F] hover:bg-[#132F4C] text-white px-3 py-2 rounded-lg text-xs md:text-[10px] font-extrabold uppercase tracking-wider flex items-center justify-center gap-1.5 w-full shadow-sm transition-colors">
             <MessageSquare size={12}/> Message
           </button>
           {(player.coachReferences?.hsName || player.coachReferences?.clubName) && (
             <button
               type="button"
               onClick={() => onViewRefs(player)}
               className="min-h-[44px] md:min-h-0 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-lg text-xs md:text-[10px] font-extrabold uppercase tracking-wider w-full transition-colors"
             >
               Coach Refs
             </button>
           )}
           {twitterHref && <a href={twitterHref} target="_blank" rel="noopener noreferrer" className="text-[10px] text-slate-400 hover:text-[#007A99] font-bold transition-colors uppercase tracking-widest flex items-center gap-1"><AtSign size={10}/> Twitter</a>}
         </div>
      </td>
      <td className="p-4 md:p-5 text-center">
         <select className={`min-h-[44px] text-base md:text-xs font-extrabold uppercase tracking-wider rounded-lg px-3 py-2 border cursor-pointer focus:outline-none transition-colors ${currentStatus ? 'bg-[#0A192F] text-white border-[#00E5FF]/50 shadow-sm' : 'bg-slate-50 text-slate-500 border-[#B8C4D0] hover:bg-slate-100'}`} value={currentStatus} onChange={(e) => onMoveToBoard(player.id, e.target.value)}>
            <option value="">+ Add to Board</option><option value="priority">⭐ Priority</option><option value="interested">👀 Interested</option><option value="pass">🚫 Pass</option>
         </select>
      </td>
      <td className="p-4 md:p-5 text-center">{safeHttpUrl(player.hudlLink) ? <a href={safeHttpUrl(player.hudlLink)} target="_blank" rel="noopener noreferrer" className="min-h-[44px] inline-flex items-center justify-center gap-1.5 text-xs md:text-[10px] font-extrabold text-white bg-slate-900 px-3 py-2 rounded-lg hover:bg-[#132F4C] transition-colors uppercase tracking-wide"><Video size={14}/> Film</a> : '-'}</td>
    </tr>
  );
};

const DraggableCard = ({ player, columnId, onClick, note, onEditNote, onMessageClick }) => {
  const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({
    id: player.id,
    data: { playerId: player.id, player, source: 'board', columnId },
  });
  const { setNodeRef: setDropRef } = useDroppable({
    id: player.id,
    data: { type: 'card', columnId, playerId: player.id },
    disabled: isDragging,
  });

  const setCombinedRef = useCallback(
    (node) => {
      setDragRef(node);
      setDropRef(node);
    },
    [setDragRef, setDropRef]
  );

  return (
    <div
      ref={setCombinedRef}
      className={`bg-white p-3.5 rounded-2xl border shadow-[0_4px_12px_rgb(0,0,0,0.03)] transition-all relative group ${
        isDragging
          ? 'opacity-35 scale-[0.98] border-dashed border-[#007A99] bg-slate-100'
          : 'border-slate-200 hover:border-[#007A99]/60 hover:shadow-md'
      }`}
    >
       <div className="flex items-center gap-3">
         <button
           type="button"
           {...listeners}
           {...attributes}
           title="Drag to move"
           aria-label={`Drag ${player.name} to move`}
           className="flex items-center justify-center w-9 h-11 rounded-xl bg-slate-100 hover:bg-[#132F4C] text-slate-600 hover:text-white border border-slate-200 hover:border-[#007A99] cursor-grab active:cursor-grabbing touch-none shrink-0 transition-colors shadow-xs"
         >
           <GripVertical size={20} strokeWidth={2.25} />
         </button>
         <AthleteAvatar
           src={player.avatar || player.photo || player.photoUrl}
           alt={player.name}
           sizeClass="w-11 h-11"
           className="cursor-pointer hover:border-[#007A99] transition-colors"
           onClick={() => onClick(player)}
         />
         <div className="flex-1 min-w-0 cursor-pointer" onClick={() => onClick(player)}>
           <p className="text-sm font-bold text-slate-800 truncate group-hover:text-[#007A99] transition-colors" style={displayFont}>{player.name}</p>
           <div className="mt-1">
             <VerificationBadge
               player={player}
               eventLabel={getVerifiedEventAttribution(player)}
               size="sm"
               variant="shield-compact"
             />
           </div>
           <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest truncate mt-1 font-metric tabular-nums">{player.primaryPos} • {player.gradYear}</p>
         </div>
         <div className="text-center shrink-0 pr-1">
           <span className="block text-[9px] font-bold text-slate-400 uppercase mb-0.5">DNA</span>
           <span className="text-sm font-black text-[#007A99] font-metric tabular-nums" style={displayFont}>{formatResolvedRushLineScore(player, '—')}</span>
         </div>
       </div>

       <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
         {note ? (
           <p className="text-[11px] text-slate-600 line-clamp-2 flex-1 leading-snug min-w-0">{note}</p>
         ) : (
           <span className="text-[10px] text-slate-400 italic flex-1 truncate">No private note yet</span>
         )}
         <div className="flex items-center gap-1.5 shrink-0">
           <button
             type="button"
             onPointerDown={(e) => e.stopPropagation()}
             onMouseDown={(e) => e.stopPropagation()}
             onClick={(e) => {
               e.stopPropagation();
               onMessageClick(player);
             }}
             title={`Message ${player.name}`}
             className="text-[10px] font-extrabold uppercase tracking-wider text-white bg-[#0A192F] hover:bg-[#132F4C] px-2.5 py-1 rounded-lg shrink-0 inline-flex items-center gap-1 shadow-xs transition-colors"
           >
             <MessageSquare size={11} /> Message
           </button>
           <button
             type="button"
             onPointerDown={(e) => e.stopPropagation()}
             onMouseDown={(e) => e.stopPropagation()}
             onClick={(e) => {
               e.stopPropagation();
               onEditNote(player);
             }}
             className="text-[10px] font-extrabold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F] bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-lg shrink-0 transition-colors"
           >
             {note ? 'Edit Note' : '+ Note'}
           </button>
         </div>
       </div>
    </div>
  );
};

const DragPreviewCard = ({ player }) => {
  if (!player) return null;
  return (
    <div className="bg-white p-3.5 rounded-2xl border-2 border-[#007A99] shadow-2xl w-[290px] rotate-1 pointer-events-none">
      <div className="flex items-center gap-3">
        <div className="flex items-center justify-center w-9 h-11 rounded-xl bg-[#0A192F] text-white shrink-0">
          <GripVertical size={20} strokeWidth={2.25} />
        </div>
        <AthleteAvatar
          src={player.avatar || player.photo || player.photoUrl}
          alt={player.name}
          sizeClass="w-11 h-11"
        />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-extrabold text-slate-900 truncate" style={displayFont}>{player.name}</p>
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest truncate mt-0.5">
            {player.primaryPos} • {player.gradYear}
          </p>
        </div>
        <div className="text-center shrink-0 pr-1">
          <span className="block text-[9px] font-bold text-slate-400 uppercase mb-0.5">DNA</span>
          <span className="text-sm font-black text-[#007A99]" style={displayFont}>{formatResolvedRushLineScore(player, '—')}</span>
        </div>
      </div>
    </div>
  );
};

const DroppableColumn = ({ id, title, players, onPlayerClick, scoutNotes, onEditNote, onMessageClick, isDraggingAny }) => {
  const { isOver, setNodeRef } = useDroppable({
    id,
    data: { type: 'column', columnId: id },
  });

  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col rounded-2xl border w-full md:flex-1 md:min-w-[300px] md:h-[650px] transition-all ${
        isOver
          ? 'bg-slate-100 border-[#007A99] ring-2 ring-[#00E5FF]/40 shadow-lg'
          : isDraggingAny
          ? 'bg-slate-50/70 border-slate-200 border-dashed'
          : 'bg-slate-50/70 border-slate-200'
      }`}
    >
       <div className={`shrink-0 p-5 border-b flex justify-between items-center rounded-t-2xl transition-colors ${isOver ? 'bg-slate-100 border-[#B8C4D0]' : 'bg-white border-slate-200'}`}>
         <h3 className="font-extrabold text-slate-800 uppercase tracking-tight text-sm" style={displayFont}>{title}</h3>
         <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${isOver ? 'bg-[#0A192F] text-white' : 'bg-slate-100 text-slate-500'}`}>{players.length}</span>
       </div>
       <div className="flex-1 p-4 min-h-[160px] md:overflow-y-auto space-y-3 rounded-b-3xl">
         {players.length === 0 ? (
           <div
             className={`h-full min-h-[120px] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center p-6 text-center transition-colors ${
               isOver
                 ? 'border-[#007A99] bg-slate-100 text-[#007A99]'
                 : 'border-slate-200 text-slate-400'
             }`}
           >
             <p className="text-xs font-extrabold uppercase tracking-wider">
               {isOver ? `Drop into ${title}` : 'Drag a prospect here'}
             </p>
           </div>
         ) : (
           players.map(p => (
             <DraggableCard
               key={p.id}
               player={p}
               columnId={id}
               onClick={onPlayerClick}
               note={scoutNotes?.[p.id] || ''}
               onEditNote={onEditNote}
               onMessageClick={onMessageClick}
             />
           ))
         )}
       </div>
    </div>
  );
};

const DroppableTabButton = ({
  dropId,
  isActive,
  isDraggingAny,
  dragAccent = 'blue',
  onClick,
  dataTour,
  children,
}) => {
  const { isOver, setNodeRef } = useDroppable({
    id: dropId,
    data: { type: 'tab', dropId },
  });

  const overClass =
    'ring-2 ring-[#00E5FF] bg-[#132F4C] text-[#00E5FF] scale-[1.02] shadow-lg';
  const inviteClass =
    'ring-2 ring-dashed ring-[#00E5FF]/50 bg-[#132F4C]/60 text-[#00E5FF]';

  return (
    <button
      ref={setNodeRef}
      type="button"
      data-tour={dataTour}
      onClick={onClick}
      className={`flex-1 py-3 px-4 rounded-xl text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition-all font-display ${
        isOver
          ? overClass
          : isDraggingAny && !isActive
          ? inviteClass
          : isActive
          ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md'
          : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'
      }`}
    >
      {children}
    </button>
  );
};

const QuickDropZone = ({ id, label, tone = 'blue' }) => {
  const { isOver, setNodeRef } = useDroppable({
    id,
    data: { type: 'quick-bar', targetId: id },
  });

  const toneClasses = {
    emerald: isOver
      ? 'bg-emerald-500 text-white border-emerald-400 scale-[1.03] shadow-lg'
      : 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40',
    blue: isOver
      ? 'bg-[#007A99] text-white border-[#00E5FF] scale-[1.03] shadow-lg'
      : 'bg-[#132F4C] text-[#00E5FF] border-[#00E5FF]/40',
    slate: isOver
      ? 'bg-slate-600 text-white border-slate-400 scale-[1.03] shadow-lg'
      : 'bg-[#132F4C]/70 text-[#B8C4D0] border-[#B8C4D0]/40',
    pink: isOver
      ? 'bg-[#007A99] text-white border-[#00E5FF] scale-[1.03] shadow-lg'
      : 'bg-[#132F4C] text-[#00E5FF] border-[#00E5FF]/40',
  };

  return (
    <div
      ref={setNodeRef}
      className={`flex-1 min-w-[140px] px-4 py-3 rounded-2xl border-2 border-dashed text-center text-[11px] font-extrabold uppercase tracking-wider transition-all ${toneClasses[tone]}`}
    >
      {label}
    </div>
  );
};


export const RecruiterPortal = ({ onSelect }) => {
  const { app, appId, db, players: allPlayers, recruiterData, setRecruiterData } = useApp();
  const isApprovedScout = recruiterData?.approved === true;
  const players = useMemo(
    () => (allPlayers || []).filter((p) => p.isHidden !== true),
    [allPlayers]
  );
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get('tab');
  const activeTab = VALID_TABS.includes(tabParam) ? tabParam : 'database';

  const setActiveTab = useCallback(
    (nextTab) => {
      const safeTab = VALID_TABS.includes(nextTab) ? nextTab : 'database';
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', safeTab);
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const [boardData, setBoardData] = useState({ priority: [], interested: [], pass: [] });
  const [compareIds, setCompareIds] = useState([]);
  const [selectedPlayerIds, setSelectedPlayerIds] = useState([]);
  const [activeDrag, setActiveDrag] = useState(null);
  const [dropToast, setDropToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showDropToast = useCallback((message) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setDropToast(message);
    toastTimerRef.current = window.setTimeout(() => {
      setDropToast(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 6 },
    })
  );

  const collisionDetectionStrategy = useCallback((args) => {
    const pointerCollisions = pointerWithin(args);
    if (pointerCollisions.length > 0) {
      return pointerCollisions;
    }
    return closestCorners(args);
  }, []);
  
  // Threaded Messaging State
  const [threads, setThreads] = useState([]);
  const [activeThreadId, setActiveThreadId] = useState(null);
  const [activeAthlete, setActiveAthlete] = useState(null);
  const [threadMessages, setThreadMessages] = useState([]);
  const [messageContent, setMessageContent] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);

  const visibleCompareIds = useMemo(
    () => compareIds.filter((id) => players.some((p) => p.id === id)),
    [compareIds, players]
  );

  const visibleThreads = useMemo(
    () => threads.filter((t) => players.some((p) => p.id === t.athleteId)),
    [threads, players]
  );

  // Drop any newly-hidden athlete from active Compare / Inbox state in real time
  useEffect(() => {
    setCompareIds((prev) => {
      const next = prev.filter((id) => players.some((p) => p.id === id));
      return next.length === prev.length ? prev : next;
    });
    setActiveAthlete((prev) =>
      prev && !players.some((p) => p.id === prev.id) ? null : prev
    );
  }, [players]);

  const [viewingRefsPlayer, setViewingRefsPlayer] = useState(null);

  // Support deep-linking directly into an athlete's Inbox thread from ProfilePage
  const messageAthleteParam = searchParams.get('messageAthlete');
  useEffect(() => {
    if (!messageAthleteParam || !recruiterData?.uid || !Array.isArray(players) || players.length === 0) return;
    const target = players.find((p) => String(p.id) === String(messageAthleteParam));
    if (target) {
      setActiveAthlete(target);
      setActiveThreadId(`${recruiterData.uid}_${target.id}`);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', 'inbox');
          next.delete('messageAthlete');
          return next;
        },
        { replace: true }
      );
    }
  }, [messageAthleteParam, recruiterData?.uid, players, setSearchParams]);

  // First-Login Tutorial State
  const scoutUserId = recruiterData?.uid || recruiterData?.email || '';
  const tutorialStorageKey = scoutUserId ? `dna_tutorial_seen_recruiter_${scoutUserId}` : null;
  const [manualTutorialOpen, setManualTutorialOpen] = useState(false);
  const [dismissedTutorialKeys, setDismissedTutorialKeys] = useState({});
  const hasSeenTutorial = useMemo(() => {
    if (!tutorialStorageKey) return true;
    if (dismissedTutorialKeys[tutorialStorageKey]) return true;
    try {
      return Boolean(localStorage.getItem(tutorialStorageKey));
    } catch {
      return true;
    }
  }, [tutorialStorageKey, dismissedTutorialKeys]);
  const isTutorialOpen = isApprovedScout && (manualTutorialOpen || !hasSeenTutorial);

  const handleCloseTutorial = () => {
    if (tutorialStorageKey) {
      try {
        localStorage.setItem(tutorialStorageKey, 'true');
      } catch {
        // Ignore storage restrictions
      }
      setDismissedTutorialKeys((prev) => ({ ...prev, [tutorialStorageKey]: true }));
    }
    setManualTutorialOpen(false);
  };

  // Private Scout Notes State
  const [scoutNotes, setScoutNotes] = useState({});
  const [editingNotePlayer, setEditingNotePlayer] = useState(null);
  const [noteDraft, setNoteDraft] = useState('');

  // Claim Program & Team Needs State
  const [showNeedsModal, setShowNeedsModal] = useState(false);
  const [matchedCollegeDocId, setMatchedCollegeDocId] = useState(null);
  const [activelyRecruiting, setActivelyRecruiting] = useState(false);
  const [recruitingNeeds, setRecruitingNeeds] = useState([]);
  const [recruitingNote, setRecruitingNote] = useState('');
  const [needYear, setNeedYear] = useState('2027');
  const [needPos, setNeedPos] = useState('QB');
  const [savingNeeds, setSavingNeeds] = useState(false);

  // Filters
  const [minDna, setMinDna] = useState(0); const [minGpa, setMinGpa] = useState(0); const [maxSprint, setMaxSprint] = useState(10); const [maxShuttle, setMaxShuttle] = useState(10); const [maxLDrill, setMaxLDrill] = useState(10); const [minBroad, setMinBroad] = useState(0); const [minVert, setMinVert] = useState(0); const [posFilter, setPosFilter] = useState('All'); const [yearFilter, setYearFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [stateFilter, setStateFilter] = useState('All');
  const [verifiedOnly, setVerifiedOnly] = useState(false); // Must default OFF so coaches see full database immediately
  const [hasFilmOnly, setHasFilmOnly] = useState(false);
  const [uncommittedOnly, setUncommittedOnly] = useState(false);

  useEffect(() => {
    if (!recruiterData?.uid || !db) return;
    
    // 1. Listen to Board Data, Private Scout Notes & live approval status
    const unsubBoard = onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'recruiters', recruiterData.uid), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.approved !== recruiterData?.approved && setRecruiterData) {
          setRecruiterData({ ...data, uid: recruiterData.uid });
        }
        if (data.board) {
          setBoardData({
            priority: Array.isArray(data.board.priority) ? data.board.priority : [],
            interested: Array.isArray(data.board.interested) ? data.board.interested : [],
            pass: Array.isArray(data.board.pass) ? data.board.pass : [],
          });
        }
        if (data.notes && typeof data.notes === 'object') {
          setScoutNotes(data.notes);
        }
      }
    });

    // 2. Listen to active Threads ONLY once scout is approved (firestore.rules enforces isApprovedScout())
    let unsubThreads = () => {};
    if (isApprovedScout) {
      const threadsQuery = query(collection(db, 'artifacts', appId, 'public', 'data', 'threads'), where("scoutId", "==", recruiterData.uid));
      unsubThreads = onSnapshot(threadsQuery, (snap) => {
        const th = []; snap.forEach(doc => th.push({ id: doc.id, ...doc.data() }));
        th.sort((a,b) => b.lastUpdate - a.lastUpdate);
        setThreads(th);
      });
    } else {
      setThreads([]);
    }

    return () => { unsubBoard(); unsubThreads(); };
  }, [recruiterData?.uid, recruiterData?.approved, isApprovedScout, db, appId, setRecruiterData]);

  useEffect(() => {
    if (!recruiterData?.school || !db) return;
    const loadCollegeProgram = async () => {
      try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'colleges'));
        const coachSchool = String(recruiterData.school || '').trim().toLowerCase();
        const coachCollegeId = String(recruiterData.collegeId || recruiterData.schoolId || '').trim().toLowerCase();

        let found = null;
        snap.forEach((d) => {
          const data = d.data();
          const docName = String(data.name || data.school || '').trim().toLowerCase();
          if (
            (coachCollegeId && d.id.toLowerCase() === coachCollegeId) ||
            (coachSchool && docName === coachSchool)
          ) {
            found = { id: d.id, ...data };
          }
        });

        if (found) {
          setMatchedCollegeDocId(found.id);
          setActivelyRecruiting(Boolean(found.activelyRecruiting));
          setRecruitingNeeds(Array.isArray(found.recruitingNeeds) ? found.recruitingNeeds : []);
          setRecruitingNote(found.recruitingNote || '');
        }
      } catch (err) {
        console.error('Error loading college program:', err);
      }
    };
    loadCollegeProgram();
  }, [recruiterData, db, appId]);

  const handleSaveTeamNeeds = async () => {
    if (!matchedCollegeDocId || !db) {
      alert(`Could not find "${recruiterData?.school}" in the Colleges directory. Make sure the school name matches your directory listing.`);
      return;
    }
    setSavingNeeds(true);
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'colleges', matchedCollegeDocId), {
        claimedBy: recruiterData.uid,
        claimedByName: recruiterData.name || '',
        claimedAt: Date.now(),
        activelyRecruiting,
        recruitingNeeds,
        recruitingNote: recruitingNote.trim(),
        updatedAt: Date.now(),
      });
      setShowNeedsModal(false);
    } catch (err) {
      alert('Failed to update Team Needs: ' + err.message);
    } finally {
      setSavingNeeds(false);
    }
  };

  useEffect(() => {
    if (!activeThreadId || !db || !recruiterData?.uid || !isApprovedScout) {
      setThreadMessages([]);
      return;
    }

    // 3. Listen to rule-compliant message slices for the currently selected thread
    const messagesCol = collection(db, 'artifacts', appId, 'public', 'data', 'messages');
    const sentQuery = query(
      messagesCol,
      where('threadId', '==', activeThreadId),
      where('scoutId', '==', recruiterData.uid),
      where('senderRole', '==', 'scout')
    );
    const approvedQuery = query(
      messagesCol,
      where('threadId', '==', activeThreadId),
      where('scoutId', '==', recruiterData.uid),
      where('status', '==', 'approved')
    );

    const bySlice = { sent: new Map(), approved: new Map() };
    const syncMerged = () => {
      const merged = new Map([...bySlice.sent, ...bySlice.approved]);
      const msgs = Array.from(merged.values()).sort((a, b) => a.timestamp - b.timestamp);
      setThreadMessages(msgs);

      // Instantly mark incoming athlete messages as "read" if the scout is viewing the thread
      msgs.forEach((m) => {
        if (m.senderRole === 'athlete' && m.status === 'approved' && !m.readAt) {
          httpsCallable(getFunctions(app), 'markMessageRead')({ messageId: m.id, appId }).catch(console.error);
        }
      });
    };

    const unsubSent = onSnapshot(
      sentQuery,
      (snap) => {
        bySlice.sent = new Map(snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
        syncMerged();
      },
      (err) => console.error('Scout sent messages listener error:', err)
    );

    const unsubApproved = onSnapshot(
      approvedQuery,
      (snap) => {
        bySlice.approved = new Map(snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
        syncMerged();
      },
      (err) => console.error('Scout approved messages listener error:', err)
    );

    return () => {
      unsubSent();
      unsubApproved();
    };
  }, [activeThreadId, db, appId, app, recruiterData?.uid, isApprovedScout]);

  const uniquePositions = useMemo(() => ['All', ...new Set(players.map(p => p.primaryPos).filter(Boolean))].sort(), [players]);
  const uniqueYears = useMemo(() => ['All', ...new Set(players.map(p => p.gradYear).filter(Boolean))].sort((a,b)=>b-a), [players]);
  const uniqueStates = useMemo(() => ['All', ...new Set(players.map(p => p.state).filter(Boolean))].sort(), [players]);
  const hasFilm = (p) => Boolean(p.hudlLink || p.youtubeLink || p.instagramReelsUrl);
  const isCommitted = (p) => Array.isArray(p.offers) && p.offers.some(o => String(o?.type || '').toLowerCase() === 'committed');

  // Precompute all-time best (PR) metrics per athlete once per players change
  const bestMetricsById = useMemo(() => {
    const map = new Map();
    for (const p of players) {
      const best = getBestEverMetrics(p);
      const resolvedScore = best.numeric.dnaScore ?? getResolvedRushLineScore(p);
      map.set(p.id, {
        ...best,
        dnaScore: resolvedScore !== null ? resolvedScore.toFixed(1) : best.dnaScore,
        numeric: {
          ...best.numeric,
          dnaScore: resolvedScore,
        },
      });
    }
    return map;
  }, [players]);

  const getPlayerBest = useCallback(
    (p) => (p ? bestMetricsById.get(p.id) || getBestEverMetrics(p) : getBestEverMetrics(null)),
    [bestMetricsById]
  );

  // Sortable Database / Leaderboard state (missing/null values always pushed to bottom)
  const [sortConfig, setSortConfig] = useState({ key: 'dnaScore', dir: 'desc' });
  const handleSort = (key, defaultDir = 'desc') => {
    setSortConfig((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: defaultDir }
    );
  };

  const filteredPlayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const getSortValue = (p, key) => {
      if (key === 'gpa') return parsePositiveNumber(p.gpa);
      const numeric = getPlayerBest(p).numeric;
      return numeric[key] ?? null;
    };

    return players.filter(p => {
      const matchesSearch =
        !q ||
        (p.name || '').toLowerCase().includes(q) ||
        (p.highSchool || '').toLowerCase().includes(q) ||
        (p.clubTeam || '').toLowerCase().includes(q) ||
        (p.city || '').toLowerCase().includes(q);

      const bestNumeric = getPlayerBest(p).numeric;
      const gpaNum = parsePositiveNumber(p.gpa) ?? 0;

      return (
        matchesSearch &&
        (posFilter === 'All' || p.primaryPos === posFilter) &&
        (yearFilter === 'All' || p.gradYear === Number(yearFilter)) &&
        (stateFilter === 'All' || p.state === stateFilter) &&
        (!verifiedOnly || isAthleteVerified(p)) &&
        (!hasFilmOnly || hasFilm(p)) &&
        (!uncommittedOnly || !isCommitted(p)) &&
        (Number(minDna) <= 0 || (bestNumeric.dnaScore !== null && bestNumeric.dnaScore >= Number(minDna))) &&
        (Number(minGpa) <= 0 || gpaNum >= Number(minGpa)) &&
        (Number(maxSprint) >= 10 || (bestNumeric.sprint !== null && bestNumeric.sprint <= Number(maxSprint))) &&
        (Number(maxShuttle) >= 10 || (bestNumeric.shuttle !== null && bestNumeric.shuttle <= Number(maxShuttle))) &&
        (Number(maxLDrill) >= 10 || (bestNumeric.lDrill !== null && bestNumeric.lDrill <= Number(maxLDrill))) &&
        (Number(minBroad) <= 0 || (bestNumeric.broadInches !== null && bestNumeric.broadInches >= Number(minBroad))) &&
        (Number(minVert) <= 0 || (bestNumeric.vertical !== null && bestNumeric.vertical >= Number(minVert)))
      );
    }).sort((a, b) => {
      const valA = getSortValue(a, sortConfig.key);
      const valB = getSortValue(b, sortConfig.key);
      if (valA === null && valB === null) {
        const verifiedDiff = (isAthleteVerified(b) ? 1 : 0) - (isAthleteVerified(a) ? 1 : 0);
        if (verifiedDiff !== 0) return verifiedDiff;
        return (a.name || '').localeCompare(b.name || '');
      }
      if (valA === null) return 1;
      if (valB === null) return -1;
      const diff = sortConfig.dir === 'asc' ? valA - valB : valB - valA;
      if (diff !== 0) return diff;
      const verifiedDiff = (isAthleteVerified(b) ? 1 : 0) - (isAthleteVerified(a) ? 1 : 0);
      if (verifiedDiff !== 0) return verifiedDiff;
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [players, getPlayerBest, sortConfig, searchQuery, stateFilter, verifiedOnly, hasFilmOnly, uncommittedOnly, minDna, maxSprint, maxShuttle, maxLDrill, minBroad, minVert, minGpa, posFilter, yearFilter]);

  const filteredVerifiedCount = useMemo(
    () => filteredPlayers.filter((p) => isAthleteVerified(p)).length,
    [filteredPlayers]
  );
// Athletes who have saved the logged-in coach's school in FamilyDashboard
  const interestedAthletes = useMemo(() => {
    const coachSchool = String(recruiterData?.school || '').trim().toLowerCase();
    const coachSchoolId = String(recruiterData?.collegeId || recruiterData?.schoolId || '').trim().toLowerCase();
    if (!coachSchool && !coachSchoolId) return [];

    return players
      .filter((p) => {
        const savedList =
          p.savedColleges ||
          p.targetColleges ||
          p.targetSchools ||
          p.collegeList ||
          [];
        if (!Array.isArray(savedList) || savedList.length === 0) return false;

        return savedList.some((item) => {
          if (typeof item === 'string') {
            const val = item.trim().toLowerCase();
            return (coachSchool && val === coachSchool) || (coachSchoolId && val === coachSchoolId);
          }
          if (item && typeof item === 'object') {
            const nameVal = String(item.name || item.school || item.schoolName || '').trim().toLowerCase();
            const idVal = String(item.id || item.collegeId || '').trim().toLowerCase();
            return (coachSchool && nameVal === coachSchool) || (coachSchoolId && idVal === coachSchoolId);
          }
          return false;
        });
      })
      .sort((a, b) => {
        const scoreA = getPlayerBest(a).numeric.dnaScore;
        const scoreB = getPlayerBest(b).numeric.dnaScore;
        if (scoreA === null && scoreB === null) {
          const verifiedDiff = (isAthleteVerified(b) ? 1 : 0) - (isAthleteVerified(a) ? 1 : 0);
          if (verifiedDiff !== 0) return verifiedDiff;
          return (a.name || '').localeCompare(b.name || '');
        }
        if (scoreA === null) return 1;
        if (scoreB === null) return -1;
        const diff = scoreB - scoreA;
        if (diff !== 0) return diff;
        const verifiedDiff = (isAthleteVerified(b) ? 1 : 0) - (isAthleteVerified(a) ? 1 : 0);
        if (verifiedDiff !== 0) return verifiedDiff;
        return (a.name || '').localeCompare(b.name || '');
      });
  }, [players, recruiterData, getPlayerBest]);

  
  const getBoardStatus = (playerId) => { if (boardData.priority.includes(playerId)) return 'priority'; if (boardData.interested.includes(playerId)) return 'interested'; if (boardData.pass.includes(playerId)) return 'pass'; return ''; };
  const handleMoveToBoard = async (playerId, destCol) => {
    if (!playerId) return;
    const cleanId = String(playerId);
    const newBoard = {
      priority: boardData.priority.filter((id) => id !== cleanId),
      interested: boardData.interested.filter((id) => id !== cleanId),
      pass: boardData.pass.filter((id) => id !== cleanId),
    };
    if (destCol && BOARD_COLUMNS.includes(destCol) && !newBoard[destCol].includes(cleanId)) {
      newBoard[destCol].push(cleanId);
    }
    setBoardData(newBoard);
    if (db && recruiterData?.uid) {
      try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'recruiters', recruiterData.uid), { board: newBoard });
      } catch (err) {
        console.error("Error saving board", err);
      }
    }
  };

  const resolveTargetColumn = useCallback(
    (overId) => {
      if (!overId) return null;
      const id = String(overId);
      if (BOARD_COLUMNS.includes(id)) return id;
      if (id === 'drop-board') return 'interested';
      if (boardData.priority.includes(id)) return 'priority';
      if (boardData.interested.includes(id)) return 'interested';
      if (boardData.pass.includes(id)) return 'pass';
      return null;
    },
    [boardData]
  );

  const handleAddToCompare = (playerId, playerName) => {
    const label = playerName || players.find((p) => p.id === playerId)?.name || 'Athlete';
    if (compareIds.includes(playerId)) {
      showDropToast(`${label} is already in Compare (${compareIds.length}/4)`);
      return;
    }
    if (compareIds.length >= 4) {
      showDropToast('Compare list is full (max 4 athletes). Remove one first.');
      return;
    }
    const next = [...compareIds, playerId];
    setCompareIds(next);
    showDropToast(`Added ${label} to Compare (${next.length}/4)`);
  };

  const handleDragStart = (event) => {
    const dragData = event.active?.data?.current;
    const rawId = String(event.active?.id || '');
    const playerId = dragData?.playerId || rawId.replace(/^db-/, '');
    const player = dragData?.player || players.find((p) => p.id === playerId) || null;
    setActiveDrag({
      playerId,
      player,
      source: dragData?.source || (rawId.startsWith('db-') ? 'database' : 'board'),
    });
  };

  const handleDragCancel = () => {
    setActiveDrag(null);
  };

  const handleDragEnd = async (event) => {
    const { active, over } = event;
    const dragData = active?.data?.current;
    const rawId = String(active?.id || '');
    const playerId = dragData?.playerId || rawId.replace(/^db-/, '');
    const draggedPlayer = dragData?.player || players.find((p) => p.id === playerId);
    setActiveDrag(null);

    if (!over || !playerId) return;

    const overId = String(over.id);

    if (overId === 'drop-compare' || overId === 'drop-compare-bar') {
      handleAddToCompare(playerId, draggedPlayer?.name);
      return;
    }

    const targetCol = resolveTargetColumn(overId);
    if (!targetCol) return;

    const currentCol = getBoardStatus(playerId);
    if (currentCol === targetCol && overId !== 'drop-board') return;

    await handleMoveToBoard(playerId, targetCol);
    const colLabels = {
      priority: 'High Priority',
      interested: 'Interested / Watch',
      pass: 'Pass / Archive',
    };
    showDropToast(`${draggedPlayer?.name || 'Athlete'} moved to ${colLabels[targetCol]}`);
  };
  const handleBatchMoveToBoard = async (destCol) => { if (selectedPlayerIds.length === 0) return; const newBoard = { priority: boardData.priority.filter(id => !selectedPlayerIds.includes(id)), interested: boardData.interested.filter(id => !selectedPlayerIds.includes(id)), pass: boardData.pass.filter(id => !selectedPlayerIds.includes(id)) }; if (destCol) newBoard[destCol].push(...selectedPlayerIds); setBoardData(newBoard); setSelectedPlayerIds([]); try { await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'recruiters', recruiterData.uid), { board: newBoard }); } catch (err) { console.error("Error saving batch update", err); } };
  const toggleSelectPlayer = (id) => setSelectedPlayerIds(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]);
  const toggleSelectAll = () => { const allFilteredIds = filteredPlayers.map(p => p.id); const areAllSelected = allFilteredIds.every(id => selectedPlayerIds.includes(id)); if (areAllSelected) setSelectedPlayerIds(prev => prev.filter(id => !allFilteredIds.includes(id))); else setSelectedPlayerIds(prev => [...new Set([...prev, ...allFilteredIds])]); };

  const handleOpenChat = (player) => {
    setActiveAthlete(player);
    setActiveThreadId(`${recruiterData.uid}_${player.id}`);
    setActiveTab('inbox');
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!messageContent.trim() || !activeAthlete) return;
    if (activeAthlete.hasGuardianEmail === false) { alert("Cannot send message: Athlete has no Parent/Guardian email on file."); return; }
    
    setSendingMessage(true);
    try {
      const sendMessage = httpsCallable(getFunctions(app), 'sendMessage');
      await sendMessage({ 
        athleteId: activeAthlete.id, 
        scoutId: recruiterData.uid, 
        content: messageContent, 
        senderRole: 'scout',
        appId 
      });
      setMessageContent('');
      setActiveThreadId(`${recruiterData.uid}_${activeAthlete.id}`);
    } catch (err) { alert("Failed to send message: " + err.message); }
    setSendingMessage(false);
  };

  const BoardStatusDropdown = ({ playerId, className = "" }) => {
    const status = getBoardStatus(playerId);
    return (
      <select 
        className={`min-h-[44px] text-base md:text-xs font-extrabold uppercase tracking-wider rounded-lg px-3 py-2 border cursor-pointer focus:outline-none transition-colors ${status ? 'bg-[#0A192F] text-white border-[#00E5FF]/50 shadow-sm' : 'bg-slate-50 text-slate-500 border-[#B8C4D0] hover:bg-slate-100'} ${className}`}
        value={status} onChange={(e) => handleMoveToBoard(playerId, e.target.value)}
      >
         <option value="">+ Add to Board</option><option value="priority">⭐ Priority</option><option value="interested">👀 Interested</option><option value="pass">🚫 Pass</option>
      </select>
    );
  };

  const handleSaveScoutNote = async () => {
    if (!editingNotePlayer) return;
    const trimmed = noteDraft.trim();
    setScoutNotes(prev => ({ ...prev, [editingNotePlayer.id]: trimmed }));
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'recruiters', recruiterData.uid), {
        [`notes.${editingNotePlayer.id}`]: trimmed,
      });
    } catch (err) {
      console.error('Error saving scout note', err);
    }
    setEditingNotePlayer(null);
  };

  const csvEscape = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

  const downloadCSV = (headers, rows, filename) => {
    const csv = [headers.map(csvEscape).join(','), ...rows.map(r => r.map(csvEscape).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const buildPlayerRow = (p, extraCols = []) => {
    const best = getPlayerBest(p);
    const committedSchool = Array.isArray(p.offers)
      ? p.offers.find(o => String(o?.type || '').toLowerCase() === 'committed')?.school || 'Uncommitted'
      : 'Uncommitted';

    return [
      p.name || '',
      p.primaryPos || '',
      p.gradYear || '',
      ...extraCols,
      best.dnaScore || '',
      committedSchool,
      p.highSchool || '',
      p.clubTeam || '',
      p.city || '',
      p.state || '',
      p.gpa || '',
      p.sat || '',
      best.sprint || '',
      best.shuttle || '',
      best.lDrill || '',
      best.mph || '',
      best.broad || '',
      best.catching || '',
      best.throwing || '',
      best.flag || '',
      p.hudlLink || p.youtubeLink || p.instagramReelsUrl || '',
      'Protected via Compliance Inbox',
      p.twitter || '',
      [p.coachReferences?.hsName, p.coachReferences?.hsEmail, p.coachReferences?.hsPhone].filter(Boolean).join(' | '),
      [p.coachReferences?.clubName, p.coachReferences?.clubEmail, p.coachReferences?.clubPhone].filter(Boolean).join(' | '),
      scoutNotes[p.id] || '',
    ];
  };

  const exportDatabaseCSV = () => {
    const headers = [
      'Name', 'Position', 'Class', 'RushLine Score', 'Status', 'High School', 'Club Team',
      'City', 'State', 'GPA', 'SAT', '40-Yd', '5-10-5 Shuttle', 'L-Drill', 'Max Speed',
      'Broad Jump', 'Catching %', 'Throwing %', 'Flag Pull %', 'Film Link',
      'Guardian Email', 'Twitter', 'HS Coach', 'Club Coach', 'Private Scout Notes'
    ];
    downloadCSV(headers, filteredPlayers.map(p => buildPlayerRow(p)), `DNA_Prospects_${new Date().toISOString().split('T')[0]}.csv`);
  };

  const exportBoardCSV = () => {
    const headers = [
      'Name', 'Position', 'Class', 'Board Status', 'RushLine Score', 'Status', 'High School', 'Club Team',
      'City', 'State', 'GPA', 'SAT', '40-Yd', '5-10-5 Shuttle', 'L-Drill', 'Max Speed',
      'Broad Jump', 'Catching %', 'Throwing %', 'Flag Pull %', 'Film Link',
      'Guardian Email', 'Twitter', 'HS Coach', 'Club Coach', 'Private Scout Notes'
    ];
    const getRows = (statusArr, label) =>
      statusArr.map(id => players.find(pl => pl.id === id)).filter(Boolean).map(p => buildPlayerRow(p, [label]));
    const rows = [
      ...getRows(boardData.priority, 'Priority'),
      ...getRows(boardData.interested, 'Interested'),
      ...getRows(boardData.pass, 'Pass'),
    ];
    downloadCSV(headers, rows, `DNA_Recruiting_Board_${new Date().toISOString().split('T')[0]}.csv`);
  };

  const totalBoardCount = boardData.priority.length + boardData.interested.length + boardData.pass.length;

  if (!isApprovedScout) {
    return (
      <div className="w-full max-w-[1100px] mx-auto px-4 py-8 sm:py-12 animate-in fade-in">
        <EmailVerificationBanner />
        <div
          data-testid="scout-pending-approval"
          className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden"
        >
          <div className="bg-[#0A192F] px-6 py-6 sm:px-8 border-b-2 border-[#00E5FF] flex items-center gap-4">
            <div className="p-3.5 rounded-2xl bg-[#132F4C] border border-[#00E5FF]/40 text-[#00E5FF] shrink-0">
              <Clock size={26} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#00E5FF]">
                College Coach Verification
              </p>
              <h1 className="text-xl sm:text-2xl font-extrabold text-white uppercase tracking-tight font-display">
                Scout Account Pending Admin Approval
              </h1>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 sm:p-5 space-y-1.5">
              <p className="text-sm font-bold text-[#0A192F]">
                Registered Program: {recruiterData?.school || 'College Program'}
              </p>
              <p className="text-xs text-slate-600">
                Coach: <span className="font-semibold text-[#0A192F]">{recruiterData?.name || 'College Coach'}</span>{' '}
                • Verified .edu Email:{' '}
                <span className="font-semibold text-[#0A192F]">{recruiterData?.email}</span>
              </p>
            </div>

            <div className="space-y-2 text-sm text-slate-600 leading-relaxed">
              <p>
                Your .edu recruiter registration has been received. To protect minor athletes and maintain NCAA/NAIA
                compliance, RushLine staff verify every college coaching account before unlocking full prospect
                databases, compliance inbox messaging, and program claim tools.
              </p>
              <p>
                Once approved, this page unlocks automatically—no need to create another account. Need expedited
                verification? Email{' '}
                <a href={`mailto:${SUPPORT_EMAIL}`} className="font-bold text-[#007A99] hover:underline">
                  {SUPPORT_EMAIL}
                </a>
                .
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Link
                to="/colleges"
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center transition-colors"
              >
                Browse College Directory
              </Link>
              <Link
                to="/events"
                className="min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-[#0A192F] text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center transition-colors"
              >
                View Upcoming Combines
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetectionStrategy}
      onDragStart={handleDragStart}
      onDragCancel={handleDragCancel}
      onDragEnd={handleDragEnd}
    >
      <div className="w-full max-w-[1600px] mx-auto p-4 py-8 animate-in fade-in relative overflow-x-clip box-border">
        <EmailVerificationBanner />
        <div className="bg-[#0A192F] rounded-2xl p-8 shadow-xl flex flex-col md:flex-row justify-between items-center gap-6 mb-8 border border-[#132F4C]">
          <div className="flex items-center gap-5">
            <div className="p-4 bg-[#132F4C] border border-[#00E5FF]/35 rounded-2xl"><Building size={28} className="text-[#00E5FF]" /></div>
            <div>
              <h2 className="text-2xl font-extrabold text-white uppercase tracking-tight font-display">Scout Portal: {recruiterData?.school}</h2>
              <p className="text-xs font-bold text-[#00E5FF] uppercase tracking-widest mt-1">Logged in as {recruiterData?.name}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-tour="scout-needs"
              onClick={() => setShowNeedsModal(true)}
              className={`text-xs font-extrabold px-4 py-2.5 rounded-full border transition-colors uppercase tracking-wider flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                activelyRecruiting
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40 hover:bg-emerald-500 hover:text-white'
                  : 'bg-[#132F4C] text-[#00E5FF] border-[#00E5FF]/40 hover:bg-[#007A99] hover:text-white'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${activelyRecruiting ? 'bg-emerald-400 animate-pulse' : 'bg-[#00E5FF]'}`} />
              {activelyRecruiting ? `Actively Recruiting (${recruitingNeeds.length})` : 'Claim & Set Team Needs'}
            </button>
            <button
              type="button"
              data-tour="scout-settings"
              onClick={() => setManualTutorialOpen(true)}
              className="text-xs font-bold text-[#00E5FF] border border-[#00E5FF]/40 bg-[#132F4C] px-4 py-2.5 rounded-full hover:bg-[#007A99] hover:text-white transition-colors uppercase tracking-wider flex items-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
            >
              <HelpCircle size={13} /> Tips
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 sm:gap-2.5 mb-8 bg-[#0A192F] p-2 rounded-2xl shadow-md border border-[#132F4C] max-w-full overflow-x-auto">
           <button data-tour="scout-search" onClick={() => setActiveTab('database')} className={`flex-1 py-3 px-4 rounded-xl text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition-all font-display ${activeTab === 'database' ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md' : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'}`}><Search size={16} className={`hidden sm:block ${activeTab === 'database' ? 'text-[#00E5FF]' : ''}`}/> Database</button>
           <button data-tour="scout-messages" onClick={() => setActiveTab('inbox')} className={`flex-1 py-3 px-4 rounded-xl text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition-all font-display ${activeTab === 'inbox' ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md' : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'}`}><MessageSquare size={16} className={`hidden sm:block ${activeTab === 'inbox' ? 'text-[#00E5FF]' : ''}`}/> Inbox</button>
           <DroppableTabButton
             dropId="drop-board"
             dataTour="scout-board"
             isActive={activeTab === 'board'}
             isDraggingAny={Boolean(activeDrag && activeDrag.source === 'database')}
             dragAccent="blue"
             onClick={() => setActiveTab('board')}
           >
             <LayoutDashboard size={16} className={`hidden sm:block ${activeTab === 'board' ? 'text-[#00E5FF]' : ''}`}/> Board
             {totalBoardCount > 0 && (
               <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${activeTab === 'board' ? 'bg-[#00E5FF] text-[#0A192F]' : 'bg-[#132F4C] text-[#00E5FF] border border-[#00E5FF]/30'}`}>
                 {totalBoardCount}
               </span>
             )}
           </DroppableTabButton>
           <button data-tour="scout-interested" onClick={() => setActiveTab('interested')} className={`flex-1 py-3 px-4 rounded-xl text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition-all font-display ${activeTab === 'interested' ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md' : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'}`}>
             <Heart size={16} className={`hidden sm:block ${activeTab === 'interested' ? 'text-[#00E5FF]' : ''}`}/> Interested
             {interestedAthletes.length > 0 && (
               <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${activeTab === 'interested' ? 'bg-[#00E5FF] text-[#0A192F]' : 'bg-[#132F4C] text-[#00E5FF] border border-[#00E5FF]/30'}`}>
                 {interestedAthletes.length}
               </span>
             )}
           </button>
           <DroppableTabButton
             dropId="drop-compare"
             dataTour="scout-compare"
             isActive={activeTab === 'compare'}
             isDraggingAny={Boolean(activeDrag)}
             dragAccent="pink"
             onClick={() => setActiveTab('compare')}
           >
             <GitCompare size={16} className={`hidden sm:block ${activeTab === 'compare' ? 'text-[#00E5FF]' : ''}`}/> Compare
             {compareIds.length > 0 && (
               <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${activeTab === 'compare' ? 'bg-[#00E5FF] text-[#0A192F]' : 'bg-[#132F4C] text-[#00E5FF] border border-[#00E5FF]/30'}`}>
                 {compareIds.length}/4
               </span>
             )}
           </DroppableTabButton>
        </div>

        {activeDrag && activeTab === 'database' && (
          <div className="sticky top-3 z-40 mb-6 bg-[#0A192F]/95 text-white p-4 rounded-3xl shadow-2xl border border-[#132F4C] animate-in fade-in">
            <div className="flex items-center justify-between gap-3 mb-3 px-1">
              <span className="text-[10px] font-black uppercase tracking-widest text-[#00E5FF]">
                Drop {activeDrag.player?.name || 'Prospect'} onto a Board Column or Compare:
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#B8C4D0]">
                Or drop onto the Board / Compare tabs above
              </span>
            </div>
            <div className="flex flex-wrap gap-3">
              <QuickDropZone id="priority" label="High Priority" tone="emerald" />
              <QuickDropZone id="interested" label="Interested / Watch" tone="blue" />
              <QuickDropZone id="pass" label="Pass / Archive" tone="slate" />
              <QuickDropZone id="drop-compare-bar" label={`Add to Compare (${compareIds.length}/4)`} tone="pink" />
            </div>
          </div>
        )}

        {activeTab === 'database' && (
          <div className="animate-in fade-in slide-in-from-left-4">
             <div className="bg-white rounded-2xl shadow-xs border border-[#B8C4D0] p-6 md:p-8 mb-8">
                <div className="flex flex-wrap justify-between items-center gap-3 mb-6 border-b border-slate-100 pb-4">
                   <div>
                     <h3 className="text-sm font-extrabold uppercase tracking-widest text-[#0A192F] font-display">Advanced Filters</h3>
                     <p data-testid="recruiter-filtered-count" className="text-xs font-semibold text-slate-600 mt-1">
                       {verifiedOnly
                         ? `Showing ${filteredPlayers.length} verified ${filteredPlayers.length === 1 ? 'athlete' : 'athletes'}`
                         : `Showing ${filteredPlayers.length} ${filteredPlayers.length === 1 ? 'athlete' : 'athletes'} (${filteredVerifiedCount} verified)`}
                     </p>
                   </div>
                   <button onClick={exportDatabaseCSV} className="text-[10px] font-bold text-white bg-[#0A192F] px-4 py-2 rounded-full flex items-center gap-2 uppercase tracking-wider hover:bg-[#132F4C] border border-[#00E5FF]/40 transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"><Download size={14} className="text-[#00E5FF]"/> Export CSV</button>
                </div>
                <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3 mb-6">
                  <div className="relative flex-1">
                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search by athlete name, high school, club, or city..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full bg-white border border-[#B8C4D0] rounded-xl pl-10 pr-4 py-2.5 text-base sm:text-xs font-semibold text-[#0A192F] focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter by Graduation Year"
                      value={yearFilter}
                      onChange={(e) => setYearFilter(e.target.value)}
                      className="bg-white border border-[#B8C4D0] rounded-xl px-3 py-2.5 text-base sm:text-xs font-bold text-[#0A192F] focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
                    >
                      {uniqueYears.map(yr => <option key={yr} value={yr}>{yr === 'All' ? 'All Grad Years' : `Class of ${yr}`}</option>)}
                    </select>
                    <select
                      aria-label="Filter by Position"
                      value={posFilter}
                      onChange={(e) => setPosFilter(e.target.value)}
                      className="bg-white border border-[#B8C4D0] rounded-xl px-3 py-2.5 text-base sm:text-xs font-bold text-[#0A192F] focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
                    >
                      {uniquePositions.map(pos => <option key={pos} value={pos}>{pos === 'All' ? 'All Positions' : pos}</option>)}
                    </select>
                    <select
                      aria-label="Filter by State"
                      value={stateFilter}
                      onChange={(e) => setStateFilter(e.target.value)}
                      className="bg-white border border-[#B8C4D0] rounded-xl px-3 py-2.5 text-base sm:text-xs font-bold text-[#0A192F] focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
                    >
                      {uniqueStates.map(st => <option key={st} value={st}>{st === 'All' ? 'All States' : st}</option>)}
                    </select>
                    <button
                      type="button"
                      data-testid="recruiter-verified-only-toggle"
                      aria-pressed={verifiedOnly}
                      onClick={() => setVerifiedOnly(!verifiedOnly)}
                      className={`px-4 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                        verifiedOnly
                          ? 'bg-[#0A192F] text-[#00E5FF] border-[#00E5FF]'
                          : 'bg-white text-[#0A192F] border-[#B8C4D0] hover:border-[#007A99]'
                      }`}
                    >
                      Verified Only
                    </button>
                    <button
                      type="button"
                      onClick={() => setHasFilmOnly(!hasFilmOnly)}
                      className={`px-4 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${hasFilmOnly ? 'bg-[#0A192F] text-white border-[#00E5FF]' : 'bg-white text-[#0A192F] border-[#B8C4D0] hover:border-[#007A99]'}`}
                    >
                      Has Film
                    </button>
                    <button
                      type="button"
                      onClick={() => setUncommittedOnly(!uncommittedOnly)}
                      className={`px-4 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${uncommittedOnly ? 'bg-[#132F4C] text-[#00E5FF] border-[#00E5FF]' : 'bg-white text-[#0A192F] border-[#B8C4D0] hover:border-[#007A99]'}`}
                    >
                      Uncommitted Only
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-5">
                   <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-2 font-metric tabular-nums">Min RushLine ({minDna})</label><input type="range" min="0" max="10" step="0.1" value={minDna} onChange={e=>setMinDna(e.target.value)} className="w-full rl-range" /></div>
                   <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-2 font-metric tabular-nums">Min GPA ({minGpa})</label><input type="range" min="0" max="4.5" step="0.1" value={minGpa} onChange={e=>setMinGpa(e.target.value)} className="w-full rl-range" /></div>
                   <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-2 font-metric tabular-nums">Max 40-Yd ({maxSprint >= 10 ? 'Any' : maxSprint + 's'})</label><input type="range" min="4.5" max="10" step="0.1" value={maxSprint} onChange={e=>setMaxSprint(e.target.value)} className="w-full rl-range" /></div>
                   <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-2 font-metric tabular-nums">Max Shuttle ({maxShuttle >= 10 ? 'Any' : maxShuttle + 's'})</label><input type="range" min="4.0" max="10" step="0.1" value={maxShuttle} onChange={e=>setMaxShuttle(e.target.value)} className="w-full rl-range" /></div>
                   <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-2 font-metric tabular-nums">Max L-Drill ({maxLDrill >= 10 ? 'Any' : maxLDrill + 's'})</label><input type="range" min="4.0" max="10" step="0.1" value={maxLDrill} onChange={e=>setMaxLDrill(e.target.value)} className="w-full rl-range" /></div>
                   <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-2 font-metric tabular-nums">Min Broad ({minBroad <= 0 ? 'Any' : minBroad + '"'})</label><input type="range" min="0" max="120" step="1" value={minBroad} onChange={e=>setMinBroad(e.target.value)} className="w-full rl-range" /></div>
                </div>
             </div>
             {selectedPlayerIds.length > 0 && (
               <div className="bg-[#0A192F] text-white p-4 rounded-2xl mb-6 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xl border border-[#132F4C] animate-in fade-in">
                  <div className="flex items-center gap-3"><span className="bg-[#00E5FF] text-[#0A192F] text-xs font-black px-3 py-1 rounded-full">{selectedPlayerIds.length}</span><span className="text-xs font-extrabold uppercase tracking-widest">Athletes Selected</span></div>
                  <div className="flex items-center gap-2 flex-wrap">
                     <span className="text-[10px] font-bold text-[#B8C4D0] uppercase tracking-widest mr-1">Batch Add to:</span>
                     <button onClick={() => handleBatchMoveToBoard('priority')} className="text-[10px] font-extrabold uppercase px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors">Priority</button>
                     <button onClick={() => handleBatchMoveToBoard('interested')} className="text-[10px] font-extrabold uppercase px-3 py-2 rounded-xl bg-[#007A99] hover:bg-[#005F77] text-white shadow-sm transition-colors">Interested</button>
                     <button onClick={() => handleBatchMoveToBoard('pass')} className="text-[10px] font-extrabold uppercase px-3 py-2 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 text-[#B8C4D0] shadow-sm transition-colors">Pass</button>
                     <button onClick={() => setSelectedPlayerIds([])} className="text-[10px] font-bold text-[#B8C4D0] hover:text-white px-2 py-1 ml-2 underline uppercase tracking-wider">Clear</button>
                  </div>
               </div>
             )}
             <div className="bg-white rounded-2xl shadow-xs border border-[#B8C4D0] overflow-hidden max-w-full">
                <div className="overflow-x-auto max-w-full">
                   <table className="w-full text-left border-collapse min-w-[1120px]">
                      <thead>
                        <tr className="bg-[#0A192F] text-[10px] font-bold text-[#B8C4D0] uppercase tracking-widest border-b border-[#132F4C]">
                           <th className="p-4 md:p-5 w-12 text-center"><input type="checkbox" checked={filteredPlayers.length > 0 && filteredPlayers.every(p => selectedPlayerIds.includes(p.id))} onChange={toggleSelectAll} className="w-4 h-4 rounded border-[#B8C4D0] accent-[#00E5FF] cursor-pointer" /></th>
                           <th className="sticky left-0 z-10 bg-[#0A192F] p-2.5 sm:p-4 md:p-5 w-[155px] sm:w-[230px] text-white">Athlete</th>
                           {[
                             { key: 'dnaScore', label: 'RushLine Score', defaultDir: 'desc' },
                           ].map((col) => {
                             const isActive = sortConfig.key === col.key;
                             return (
                               <th key={col.key} className="p-4 md:p-5 text-center whitespace-nowrap">
                                 <button
                                   type="button"
                                   onClick={() => handleSort(col.key, col.defaultDir)}
                                   className={`inline-flex items-center gap-1 uppercase tracking-widest transition-colors ${isActive ? 'text-[#00E5FF] font-extrabold' : 'text-[#B8C4D0] hover:text-white'}`}
                                 >
                                   {col.label}
                                   <ArrowUpDown size={11} />
                                   {isActive && <span className="text-[9px]">{sortConfig.dir === 'asc' ? '↑' : '↓'}</span>}
                                 </button>
                               </th>
                             );
                           })}
                           <th className="p-4 md:p-5 text-center whitespace-nowrap">Pos / Yr</th>
                           {[
                             { key: 'sprint', label: '40-Yd', defaultDir: 'asc' },
                             { key: 'shuttle', label: 'Shuttle', defaultDir: 'asc' },
                             { key: 'mph', label: 'Max Speed', defaultDir: 'desc' },
                             { key: 'broadInches', label: 'Broad', defaultDir: 'desc' },
                             { key: 'catching', label: 'Catch / Flag', defaultDir: 'desc' },
                             { key: 'gpa', label: 'GPA', defaultDir: 'desc' },
                           ].map((col) => {
                             const isActive = sortConfig.key === col.key;
                             return (
                               <th key={col.key} className="p-4 md:p-5 text-center whitespace-nowrap">
                                 <button
                                   type="button"
                                   onClick={() => handleSort(col.key, col.defaultDir)}
                                   className={`inline-flex items-center gap-1 uppercase tracking-widest transition-colors ${isActive ? 'text-[#00E5FF] font-extrabold' : 'text-[#B8C4D0] hover:text-white'}`}
                                 >
                                   {col.label}
                                   <ArrowUpDown size={11} />
                                   {isActive && <span className="text-[9px]">{sortConfig.dir === 'asc' ? '↑' : '↓'}</span>}
                                 </button>
                               </th>
                             );
                           })}
                           <th className="p-4 md:p-5 text-center">Contact</th>
                           <th className="p-4 md:p-5 text-center">Board Status</th>
                           <th className="p-4 md:p-5 text-center">Tape</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {filteredPlayers.length === 0 ? <tr><td colSpan="13" className="p-16 text-center text-sm font-medium text-slate-400">No athletes match criteria.</td></tr> : 
                          filteredPlayers.map(p => <DatabaseRow key={p.id} player={p} bestMetrics={getPlayerBest(p)} onSelect={onSelect} boardData={boardData} onMoveToBoard={handleMoveToBoard} isSelected={selectedPlayerIds.includes(p.id)} onToggleSelect={toggleSelectPlayer} onMessageClick={handleOpenChat} onViewRefs={setViewingRefsPlayer} />)
                        }
                      </tbody>
                   </table>
                </div>
             </div>
          </div>
        )}

        {activeTab === 'inbox' && (
          <div className="animate-in fade-in slide-in-from-right-4 bg-white rounded-2xl shadow-xs border border-slate-200 flex flex-col md:flex-row overflow-hidden h-[calc(100dvh-11rem)] min-h-[480px] md:h-[700px]">
            {/* THREAD LIST (LEFT SIDEBAR) */}
            <div className="w-full md:w-1/3 border-b md:border-b-0 md:border-r border-slate-100 bg-slate-50/50 flex flex-col h-1/3 md:h-full">
              <div className="p-5 border-b border-slate-100 bg-white">
                <h3 className="font-extrabold uppercase tracking-tight text-slate-900" style={displayFont}>Active Conversations</h3>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {visibleThreads.length === 0 ? (
                   <p className="text-center text-xs font-bold text-slate-400 uppercase tracking-widest p-6">No messages yet.</p>
                ) : (
                   visibleThreads.map(t => (
                     <div key={t.threadId} onClick={() => { setActiveThreadId(t.threadId); setActiveAthlete(players.find(p=>p.id===t.athleteId)); }} className={`p-4 rounded-2xl cursor-pointer transition-all border ${activeThreadId === t.threadId ? 'bg-white border-[#007A99] shadow-sm' : 'border-transparent hover:bg-slate-100'}`}>
                       <div className="flex justify-between items-start mb-1">
                         <p className="font-extrabold text-sm text-slate-900 truncate pr-2" style={displayFont}>{t.athleteName}</p>
                         <span className="text-[9px] font-bold text-slate-400 uppercase shrink-0 font-metric tabular-nums">{new Date(t.lastUpdate).toLocaleDateString()}</span>
                       </div>
                       <p className="text-xs text-slate-500 truncate">{t.lastMessagePreview}</p>
                     </div>
                   ))
                )}
              </div>
            </div>

            {/* CHAT WINDOW (RIGHT PANE) */}
            <div className="w-full md:w-2/3 flex flex-col bg-white h-2/3 md:h-full">
               {activeAthlete ? (
                 <>
                   <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-white shadow-sm z-10">
                     <div className="flex items-center gap-4">
                       <AthleteAvatar src={activeAthlete.avatar || activeAthlete.photo || activeAthlete.photoUrl} alt={activeAthlete.name} sizeClass="w-12 h-12" className="cursor-pointer hover:border-[#007A99] transition-colors" onClick={() => onSelect(activeAthlete)} />
                       <div>
                         <h3 className="font-extrabold text-lg text-slate-900 uppercase cursor-pointer hover:text-[#007A99] transition-colors" style={displayFont} onClick={() => onSelect(activeAthlete)}>{activeAthlete.name}</h3>
                         <p className="text-[10px] font-bold text-[#007A99] uppercase tracking-widest font-metric tabular-nums">{activeAthlete.primaryPos} • Class of {activeAthlete.gradYear}</p>
                       </div>
                     </div>
                     <span className="hidden md:block font-black text-xl text-[#007A99] bg-slate-50 px-4 py-1.5 rounded-xl border border-slate-100 shadow-sm font-metric tabular-nums" style={displayFont}>{getPlayerBest(activeAthlete).dnaScore || formatResolvedRushLineScore(activeAthlete, '—')}</span>
                   </div>
                   
                   <div className="flex-1 overflow-y-auto p-6 bg-slate-50/50 flex flex-col gap-4">
                     {threadMessages.filter(m => m.status !== 'rejected' && (m.senderRole === 'scout' || m.status === 'approved')).length === 0 ? (
                       <div className="m-auto text-center">
                         <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center mx-auto mb-3 shadow-sm border border-slate-100"><Shield className="text-emerald-500" size={20} /></div>
                         <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">NCAA Compliance Engine Active</p>
                         <p className="text-[11px] text-slate-500 mt-2 max-w-[250px] mx-auto">Messages sent will be routed to the athlete's Parent/Guardian Dashboard for approval before delivery.</p>
                       </div>
                     ) : (
                       threadMessages.filter(m => m.status !== 'rejected' && (m.senderRole === 'scout' || m.status === 'approved')).map(msg => {
                          const isScout = msg.senderRole === 'scout';
                          return (
                            <div key={msg.id} className={`flex flex-col max-w-[80%] md:max-w-[70%] ${isScout ? 'self-end items-end' : 'self-start items-start'}`}>
                              <div className={`p-4 rounded-2xl ${isScout ? 'bg-[#0A192F] text-white rounded-tr-sm shadow-md' : 'bg-white border border-slate-200 text-slate-700 rounded-tl-sm shadow-sm'}`}>
                                <p className="text-sm font-medium leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                              </div>
                              <div className="flex items-center gap-1.5 mt-1.5 px-1">
                                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest font-metric tabular-nums">
                                  {new Date(msg.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                                </span>
                                {isScout && (
                                  <span className="text-slate-400">
                                    {msg.readAt ? <CheckCheck size={12} className="text-[#007A99]" /> : (msg.status === 'pending' ? <Clock size={10} /> : <Check size={12} />)}
                                  </span>
                                )}
                              </div>
                              {isScout && msg.status === 'pending' && <span className="text-[8px] font-bold text-slate-400 uppercase tracking-widest pr-1 mt-0.5">Delivered to Parent</span>}
                            </div>
                          )
                       })
                     )}
                   </div>
                   
                   <div className="p-4 pr-16 sm:pr-4 bg-white border-t border-slate-100">
                     <form onSubmit={handleSendMessage} className="flex items-center gap-2.5">
                       <input type="text" placeholder={`Secure message to ${activeAthlete.name}...`} className="flex-1 min-h-[44px] bg-slate-50 border border-slate-200 rounded-full px-5 py-2.5 text-base sm:text-sm font-medium focus:outline-none focus:border-[#00E5FF] focus:ring-1 focus:ring-[#00E5FF] transition-all" value={messageContent} onChange={e => setMessageContent(e.target.value)} />
                       <button type="submit" aria-label="Send message" disabled={sendingMessage || !messageContent.trim()} className="w-11 h-11 shrink-0 bg-[#0A192F] hover:bg-[#132F4C] disabled:bg-slate-300 text-white rounded-full flex items-center justify-center transition-colors shadow-sm">
                         {sendingMessage ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} className="ml-0.5" />}
                       </button>
                     </form>
                   </div>
                 </>
               ) : (
                 <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-slate-50/30">
                   <MessageSquare size={48} className="text-slate-200 mb-4" />
                   <h3 className="font-extrabold text-slate-400 uppercase tracking-tight text-xl" style={displayFont}>No Conversation Selected</h3>
                   <p className="text-sm font-medium text-slate-400 mt-2">Select a thread from the sidebar, or start a new conversation from the Database tab.</p>
                 </div>
               )}
            </div>
          </div>
        )}

        {activeTab === 'board' && (
          <div className="animate-in fade-in slide-in-from-right-4">
             <div className="mb-8 p-6 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
                <div className="flex items-center gap-4">
                   <div className="p-3 bg-amber-50 rounded-2xl"><Star className="text-amber-500 shrink-0" size={24} /></div>
                   <div>
                     <h3 className="text-lg font-extrabold uppercase tracking-tight text-slate-900" style={displayFont}>Recruiting Board</h3>
                     <p className="text-[11px] font-semibold text-slate-400 uppercase mt-0.5">Drag cards by the grip handle across columns or drop onto Compare.</p>
                   </div>
                </div>
                <button onClick={exportBoardCSV} className="text-[10px] font-bold text-white bg-slate-900 px-5 py-2.5 rounded-full flex items-center gap-2 uppercase tracking-wider hover:bg-[#132F4C] transition-colors shadow-sm whitespace-nowrap"><Download size={14}/> Export Board to CSV</button>
             </div>
             <div className="flex flex-col md:flex-row gap-6 md:overflow-x-auto max-w-full pb-6">
                <DroppableColumn
                  id="priority"
                  title="High Priority"
                  players={boardData.priority.map(id => players.find(p=>p.id===id)).filter(Boolean)}
                  onPlayerClick={onSelect}
                  scoutNotes={scoutNotes}
                  onEditNote={(p) => { setEditingNotePlayer(p); setNoteDraft(scoutNotes[p.id] || ''); }}
                  onMessageClick={handleOpenChat}
                  isDraggingAny={Boolean(activeDrag)}
                />
                <DroppableColumn
                  id="interested"
                  title="Interested / Watch"
                  players={boardData.interested.map(id => players.find(p=>p.id===id)).filter(Boolean)}
                  onPlayerClick={onSelect}
                  scoutNotes={scoutNotes}
                  onEditNote={(p) => { setEditingNotePlayer(p); setNoteDraft(scoutNotes[p.id] || ''); }}
                  onMessageClick={handleOpenChat}
                  isDraggingAny={Boolean(activeDrag)}
                />
                <DroppableColumn
                  id="pass"
                  title="Pass / Archive"
                  players={boardData.pass.map(id => players.find(p=>p.id===id)).filter(Boolean)}
                  onPlayerClick={onSelect}
                  scoutNotes={scoutNotes}
                  onEditNote={(p) => { setEditingNotePlayer(p); setNoteDraft(scoutNotes[p.id] || ''); }}
                  onMessageClick={handleOpenChat}
                  isDraggingAny={Boolean(activeDrag)}
                />
             </div>
          </div>
        )}
{activeTab === 'interested' && (
          <div className="animate-in fade-in slide-in-from-right-4">
            <div className="mb-8 p-6 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-rose-50 rounded-2xl">
                  <Heart className="text-[#007A99] shrink-0" size={24} />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold uppercase tracking-tight text-slate-900" style={displayFont}>
                    Athletes Interested in {recruiterData?.school}
                  </h3>
                  <p className="text-[11px] font-semibold text-slate-400 uppercase mt-0.5">
                    Prospects who have added your program to their target college list.
                  </p>
                </div>
              </div>
              <span className="text-xs font-extrabold uppercase tracking-wider px-4 py-2 rounded-full bg-rose-50 text-[#007A99] border border-rose-200">
                {interestedAthletes.length} Warm {interestedAthletes.length === 1 ? 'Lead' : 'Leads'}
              </span>
            </div>

            {interestedAthletes.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center shadow-xs">
                <Heart size={48} className="mx-auto text-slate-200 mb-4" />
                <h4 className="text-lg font-bold text-slate-800 uppercase tracking-tight" style={displayFont}>
                  No Saved Interest Yet
                </h4>
                <p className="text-sm text-slate-400 mt-2 font-medium max-w-md mx-auto">
                  When athletes save {recruiterData?.school} to their college list in their Family Dashboard, they will automatically appear here.
                </p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden max-w-full">
                <div className="overflow-x-auto max-w-full">
                  <table className="w-full text-left border-collapse min-w-[850px]">
                    <thead>
                      <tr className="bg-slate-50/80 text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b border-slate-100">
                        <th className="sticky left-0 z-10 bg-slate-50 p-3 sm:p-5 w-[155px] sm:w-[240px]">Athlete</th>
                        <th className="p-5 text-center">RushLine Score</th>
                        <th className="p-5 text-center">Pos / Yr</th>
                        <th className="p-5 text-center">40-Yd</th>
                        <th className="p-5 text-center">GPA</th>
                        <th className="p-5 text-center">Contact</th>
                        <th className="p-5 text-center">Board Status</th>
                        <th className="p-5 text-center">Tape</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {interestedAthletes.map((p) => {
                        const best = getPlayerBest(p);
                        return (
                        <tr key={p.id} className="hover:bg-slate-50/80 transition-colors group">
                          <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] p-2.5 sm:p-4 md:p-5 max-w-[165px] sm:max-w-none">
                            <div className="flex items-center gap-2.5 sm:gap-4">
                              <AthleteAvatar
                                src={p.avatar || p.photo || p.photoUrl}
                                alt={p.name}
                                sizeClass="w-10 h-10"
                                className="cursor-pointer hover:border-[#007A99]"
                                onClick={() => onSelect(p)}
                              />
                               <div onClick={() => onSelect(p)} className="cursor-pointer min-w-0">
                                 <p className="font-extrabold text-slate-900 text-sm group-hover:text-[#007A99]" style={displayFont}>
                                   {p.name}
                                 </p>
                                 <div className="mt-1">
                                   <VerificationBadge
                                     player={p}
                                     eventLabel={getVerifiedEventAttribution(p)}
                                     size="sm"
                                     variant="shield-compact"
                                   />
                                 </div>
                                 <p className="text-slate-400 text-[10px] font-bold tracking-widest uppercase mt-1">
                                   {p.city}, {p.state}
                                 </p>
                               </div>
                            </div>
                          </td>
                          <td className="p-4 md:p-5 text-center">
                            <span className="font-black text-lg text-[#007A99] bg-white px-3 py-1 rounded-lg border border-slate-100 shadow-sm font-metric tabular-nums" style={displayFont}>
                              {best.dnaScore || formatResolvedRushLineScore(p, '—')}
                            </span>
                          </td>
                          <td className="p-4 md:p-5 text-center text-xs font-bold text-slate-600 font-metric tabular-nums">
                            {p.primaryPos} / {p.gradYear}
                          </td>
                          <td className="p-4 md:p-5 text-center text-xs font-semibold text-slate-600 font-metric tabular-nums">
                            {best.sprint || '-'}
                          </td>
                          <td className="p-4 md:p-5 text-center text-xs font-semibold text-slate-600 font-metric tabular-nums">
                            {p.gpa || '-'}
                          </td>
                          <td className="p-4 md:p-5 text-center">
                            <button
                              type="button"
                              onClick={() => handleOpenChat(p)}
                              className="min-h-[44px] bg-[#0A192F] hover:bg-[#132F4C] text-white px-3 py-2 rounded-lg text-xs md:text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors"
                            >
                              <MessageSquare size={12} /> Message
                            </button>
                          </td>
                          <td className="p-4 md:p-5 text-center">
                            <BoardStatusDropdown playerId={p.id} />
                          </td>
                          <td className="p-4 md:p-5 text-center">
                            {safeHttpUrl(p.hudlLink) ? (
                              <a
                                href={safeHttpUrl(p.hudlLink)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 text-xs md:text-[10px] font-extrabold text-white bg-slate-900 px-3 py-2 rounded-lg hover:bg-[#132F4C] transition-colors uppercase tracking-wide"
                              >
                                <Video size={14} /> Film
                              </a>
                            ) : (
                              '-'
                            )}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
        {activeTab === 'compare' && (
          <div className="animate-in fade-in slide-in-from-right-4 flex flex-col lg:flex-row gap-6 items-start">
            {/* LEFT SIDEBAR: SEARCH, FILTERS & CLICKABLE ATHLETE LIST */}
            <div className="w-full lg:w-80 shrink-0 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col lg:max-h-[820px]">
              <div className="p-5 border-b border-slate-100 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold uppercase tracking-tight text-slate-900" style={displayFont}>
                    Select Athletes ({compareIds.length}/4)
                  </h3>
                  {compareIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCompareIds([])}
                      className="text-[10px] font-bold uppercase tracking-wider text-rose-500 hover:underline"
                    >
                      Clear All
                    </button>
                  )}
                </div>

                {/* Search Input */}
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search name, school, club..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-base sm:text-xs font-semibold text-slate-700 focus:outline-none focus:border-[#00E5FF]"
                  />
                </div>

                {/* Pos / Class / State Filters */}
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={posFilter}
                    onChange={(e) => setPosFilter(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-base sm:text-[11px] font-bold text-slate-700 focus:outline-none focus:border-[#00E5FF]"
                  >
                    {uniquePositions.map(pos => <option key={pos} value={pos}>{pos === 'All' ? 'Pos' : pos}</option>)}
                  </select>
                  <select
                    value={yearFilter}
                    onChange={(e) => setYearFilter(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-base sm:text-[11px] font-bold text-slate-700 focus:outline-none focus:border-[#00E5FF]"
                  >
                    {uniqueYears.map(yr => <option key={yr} value={yr}>{yr === 'All' ? 'Class' : yr}</option>)}
                  </select>
                  <select
                    value={stateFilter}
                    onChange={(e) => setStateFilter(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-base sm:text-[11px] font-bold text-slate-700 focus:outline-none focus:border-[#00E5FF]"
                  >
                    {uniqueStates.map(st => <option key={st} value={st}>{st === 'All' ? 'State' : st}</option>)}
                  </select>
                </div>

                {/* Quick Toggles */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-pressed={verifiedOnly}
                    onClick={() => setVerifiedOnly(!verifiedOnly)}
                    className={`flex-1 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider border transition-colors ${verifiedOnly ? 'bg-[#0f172a] text-cyan-200 border-[#007A99]' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'}`}
                  >
                    Verified
                  </button>
                  <button
                    type="button"
                    onClick={() => setHasFilmOnly(!hasFilmOnly)}
                    className={`flex-1 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider border transition-colors ${hasFilmOnly ? 'bg-[#0A192F] text-white border-[#007A99]' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'}`}
                  >
                    Film
                  </button>
                  <button
                    type="button"
                    onClick={() => setUncommittedOnly(!uncommittedOnly)}
                    className={`flex-1 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider border transition-colors ${uncommittedOnly ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'}`}
                  >
                    Uncommitted
                  </button>
                </div>
              </div>

              {/* Scrollable Filtered Roster */}
              <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[400px] lg:max-h-none">
                {filteredPlayers.length === 0 ? (
                  <p className="text-center text-xs text-slate-400 font-medium py-8">No athletes match filters.</p>
                ) : (
                  filteredPlayers.map((p) => {
                    const isAdded = compareIds.includes(p.id);
                    const isFull = !isAdded && compareIds.length >= 4;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={isFull}
                        onClick={() => {
                          if (isAdded) {
                            setCompareIds(compareIds.filter(cid => cid !== p.id));
                          } else if (compareIds.length < 4) {
                            setCompareIds([...compareIds, p.id]);
                          }
                        }}
                        className={`w-full text-left p-3 rounded-2xl border transition-all flex items-center gap-3 ${
                          isAdded
                            ? 'bg-slate-100 border-[#007A99] shadow-xs'
                            : isFull
                            ? 'bg-slate-50 border-slate-100 opacity-50 cursor-not-allowed'
                            : 'bg-white border-slate-100 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <AthleteAvatar
                          src={p.avatar || p.photo || p.photoUrl}
                          alt={p.name}
                          sizeClass="w-9 h-9"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 truncate" style={displayFont}>{p.name}</p>
                          <div className="mt-1">
                            <VerificationBadge
                              player={p}
                              eventLabel={getVerifiedEventAttribution(p)}
                              size="sm"
                              variant="shield-compact"
                            />
                          </div>
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate mt-1">
                            {p.primaryPos} • {p.gradYear} • {p.state || 'N/A'}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="block text-xs font-black text-[#007A99]" style={displayFont}>{getPlayerBest(p).dnaScore || '—'}</span>
                          {isAdded && (
                            <span className="text-[9px] font-extrabold text-[#007A99] uppercase">Added ✓</span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* RIGHT MAIN PANE: HEAD-TO-HEAD COMPARISON MATRIX */}
            <div className="flex-1 min-w-0 w-full">
              {visibleCompareIds.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center shadow-xs">
                  <GitCompare size={48} className="mx-auto text-slate-200 mb-4" />
                  <h4 className="text-lg font-bold text-slate-800 uppercase tracking-tight" style={displayFont}>
                    No Athletes Selected
                  </h4>
                  <p className="text-sm text-slate-400 mt-2 font-medium max-w-md mx-auto">
                    Use the filters and athlete list on the left to select up to 4 prospects for a side-by-side comparison.
                  </p>
                </div>
              ) : (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden max-w-full">
                  <div className="overflow-x-auto max-w-full">
                    <table className="w-full text-left border-collapse min-w-[650px]">
                      <thead>
                        <tr>
                          <th className="sticky left-0 z-10 p-5 border-b border-r border-slate-100 bg-slate-50 w-44 align-bottom shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                            <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">Measured Metric</span>
                          </th>
                          {visibleCompareIds.map(id => {
                            const p = players.find(player => player.id === id); if (!p) return null;
                            return (
                              <th key={p.id} className="p-5 border-b border-r last:border-r-0 border-slate-100 text-center relative w-56 bg-white">
                                <button type="button" aria-label={`Remove ${p.name} from compare`} onClick={() => setCompareIds(compareIds.filter(cid => cid !== p.id))} className="absolute top-2 right-2 min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-rose-400 hover:bg-rose-50 hover:text-rose-600 rounded-full transition-colors"><X size={16}/></button>
                                <AthleteAvatar src={p.avatar || p.photo || p.photoUrl} alt={p.name} sizeClass="w-16 h-16" paddingClass="p-1.5" className="mx-auto mb-3" />
                                <div className="font-extrabold text-slate-900 uppercase text-sm tracking-tight cursor-pointer hover:text-[#007A99] transition-colors" style={displayFont} onClick={() => onSelect(p)}>{p.name}</div>
                                <div className="flex justify-center mt-1.5">
                                  <VerificationBadge
                                    player={p}
                                    eventLabel={getVerifiedEventAttribution(p)}
                                    size="sm"
                                    variant="shield-compact"
                                  />
                                </div>
                                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1 mb-3 font-metric tabular-nums">{p.primaryPos} • Class of {p.gradYear}</div>
                                <div className="space-y-2">
                                  <BoardStatusDropdown playerId={p.id} className="w-full" />
                                  <button
                                    type="button"
                                    onClick={() => handleOpenChat(p)}
                                    className="w-full min-h-[44px] bg-[#0A192F] hover:bg-[#132F4C] text-white px-3 py-2 rounded-lg text-xs md:text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                                  >
                                    <MessageSquare size={12} /> Message
                                  </button>
                                </div>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {[
                          { label: 'RushLine Score', bestKey: 'dnaScore', numKey: 'dnaScore', direction: 'higher', isScore: true },
                          { label: 'High School GPA', playerKey: 'gpa', direction: 'higher' },
                          { label: 'State / Location', playerKey: 'state', direction: null },
                          { label: '40-Yd Dash', bestKey: 'sprint', numKey: 'sprint', direction: 'lower' },
                          { label: '5-10-5 Shuttle', bestKey: 'shuttle', numKey: 'shuttle', direction: 'lower' },
                          { label: 'L-Drill', bestKey: 'lDrill', numKey: 'lDrill', direction: 'lower' },
                          { label: 'Max Speed', bestKey: 'mph', numKey: 'mph', direction: 'higher' },
                          { label: 'Broad Jump', bestKey: 'broad', numKey: 'broadInches', direction: 'higher' },
                          { label: 'Vertical Jump', bestKey: 'vertical', numKey: 'vertical', direction: 'higher' },
                          { label: 'Catching %', bestKey: 'catching', numKey: 'catching', direction: 'higher' },
                          { label: 'Throwing %', bestKey: 'throwing', numKey: 'throwing', direction: 'higher' },
                          { label: 'Flag Pull %', bestKey: 'flag', numKey: 'flag', direction: 'higher' }
                        ].map((metric, i) => {
                          const rowEntries = visibleCompareIds.map((id) => {
                            const p = players.find(player => player.id === id);
                            if (!p) return { id, p: null, display: null, numeric: null };
                            const best = getPlayerBest(p);
                            const display = metric.bestKey ? best[metric.bestKey] : p[metric.playerKey];
                            const numeric = metric.numKey
                              ? best.numeric[metric.numKey]
                              : metric.playerKey === 'gpa'
                              ? parsePositiveNumber(p.gpa)
                              : null;
                            return { id, p, display, numeric };
                          });

                          const validNums = metric.direction
                            ? rowEntries.map(e => e.numeric).filter(n => n !== null)
                            : [];
                          const winningVal =
                            validNums.length >= 2
                              ? metric.direction === 'lower'
                                ? Math.min(...validNums)
                                : Math.max(...validNums)
                              : null;

                          return (
                            <tr key={i} className="hover:bg-slate-50/50 transition-colors group">
                              <td className="sticky left-0 z-10 p-4 border-r border-slate-100 bg-slate-50 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] text-xs font-bold uppercase tracking-widest text-slate-600">{metric.label}</td>
                              {rowEntries.map(({ id, p, display, numeric }) => {
                                if (!p) return <td key={id} className="p-4 border-r border-slate-100"></td>;
                                const isWinner = winningVal !== null && numeric !== null && numeric === winningVal;
                                return (
                                  <td
                                    key={id}
                                    className={`p-4 text-center border-r last:border-r-0 border-slate-100 ${
                                      isWinner
                                        ? 'bg-slate-100'
                                        : metric.isScore
                                        ? 'bg-slate-50/30'
                                        : ''
                                    }`}
                                  >
                                    {metric.isScore ? (
                                      <div className="inline-flex flex-col items-center gap-1">
                                        <span className="font-black text-2xl text-[#007A99]" style={displayFont}>{display || '—'}</span>
                                        {isWinner && (
                                          <span className="text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#0A192F] text-white">
                                            Best
                                          </span>
                                        )}
                                      </div>
                                    ) : (
                                      <div className="inline-flex items-center justify-center gap-1.5">
                                        <span className={`text-sm font-metric ${isWinner ? 'font-extrabold text-[#007A99]' : 'font-semibold text-slate-700'}`}>
                                          {display || '-'}
                                        </span>
                                        {isWinner && (
                                          <span className="text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-slate-100 text-[#007A99]">
                                            Best
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                        <tr className="bg-slate-50/30">
                          <td className="p-4 border-r border-slate-100 text-xs font-bold uppercase tracking-widest text-slate-600 align-middle">Highlight Film</td>
                          {visibleCompareIds.map(id => {
                            const p = players.find(player => player.id === id);
                            return (
                              <td key={id} className="p-4 text-center border-r last:border-r-0 border-slate-100">
                                {safeHttpUrl(p?.hudlLink) ? <a href={safeHttpUrl(p.hudlLink)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[10px] font-extrabold text-white bg-slate-900 px-4 py-2 rounded-lg hover:bg-[#132F4C] transition-colors uppercase tracking-wide shadow-sm"><Video size={14}/> Film</a> : <span className="text-sm font-medium text-slate-400">-</span>}
                              </td>
                            );
                          })}
                        </tr>
                        <tr className="bg-slate-100/60 border-t-2 border-slate-200">
                          <td className="p-4 border-r border-slate-200 text-xs font-black uppercase tracking-widest text-slate-700 align-middle">Board Status</td>
                          {visibleCompareIds.map(id => <td key={id} className="p-4 text-center border-r last:border-r-0 border-slate-200"><BoardStatusDropdown playerId={id} className="w-full" /></td>)}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

            
        {editingNotePlayer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
            <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl border border-slate-200">
              <div className="flex justify-between items-center mb-3">
                <h3 className="font-extrabold text-slate-900 uppercase text-sm" style={displayFont}>
                  Private Note: {editingNotePlayer.name}
                </h3>
                <button onClick={() => setEditingNotePlayer(null)} className="text-slate-400 hover:text-slate-600"><X size={18} /></button>
              </div>
              <textarea
                rows={4}
                placeholder="Private staff notes (e.g., Invite to June camp, great hip turn, 3.8 GPA)..."
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm text-slate-800 focus:outline-none focus:border-[#00E5FF]"
              />
              <div className="flex justify-end gap-2 mt-4">
                <button onClick={() => setEditingNotePlayer(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100">Cancel</button>
                <button onClick={handleSaveScoutNote} className="px-5 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider bg-[#0A192F] hover:bg-[#132F4C] text-white">Save Note</button>
              </div>
            </div>
          </div>
        )}

        {viewingRefsPlayer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
            <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl border border-slate-200">
              <div className="flex justify-between items-center mb-4">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-600 block">
                    Verified Scout Reference Check
                  </span>
                  <h3 className="font-extrabold text-slate-900 uppercase text-base" style={displayFont}>
                    {viewingRefsPlayer.name} — Coach Contacts
                  </h3>
                </div>
                <button onClick={() => setViewingRefsPlayer(null)} className="text-slate-400 hover:text-slate-600">
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-3">
                {viewingRefsPlayer.coachReferences?.hsName && (
                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block mb-1">
                      High School Coach ({viewingRefsPlayer.highSchool || 'HS'})
                    </span>
                    <p className="text-sm font-extrabold text-slate-900">{viewingRefsPlayer.coachReferences.hsName}</p>
                    {viewingRefsPlayer.coachReferences.hsEmail && (
                      <a href={`mailto:${viewingRefsPlayer.coachReferences.hsEmail}`} className="text-xs font-bold text-[#007A99] hover:underline block mt-1">
                        {viewingRefsPlayer.coachReferences.hsEmail}
                      </a>
                    )}
                    {viewingRefsPlayer.coachReferences.hsPhone && (
                      <a href={`tel:${viewingRefsPlayer.coachReferences.hsPhone}`} className="text-xs font-semibold text-slate-600 hover:underline block mt-0.5">
                        {viewingRefsPlayer.coachReferences.hsPhone}
                      </a>
                    )}
                  </div>
                )}

                {viewingRefsPlayer.coachReferences?.clubName && (
                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block mb-1">
                      Club Coach ({viewingRefsPlayer.clubTeam || 'Club'})
                    </span>
                    <p className="text-sm font-extrabold text-slate-900">{viewingRefsPlayer.coachReferences.clubName}</p>
                    {viewingRefsPlayer.coachReferences.clubEmail && (
                      <a href={`mailto:${viewingRefsPlayer.coachReferences.clubEmail}`} className="text-xs font-bold text-[#007A99] hover:underline block mt-1">
                        {viewingRefsPlayer.coachReferences.clubEmail}
                      </a>
                    )}
                    {viewingRefsPlayer.coachReferences.clubPhone && (
                      <a href={`tel:${viewingRefsPlayer.coachReferences.clubPhone}`} className="text-xs font-semibold text-slate-600 hover:underline block mt-0.5">
                        {viewingRefsPlayer.coachReferences.clubPhone}
                      </a>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
        
        {/* CLAIM PROGRAM & TEAM NEEDS MODAL */}
        {showNeedsModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4 animate-in fade-in">
            <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
              <div className="bg-slate-900 text-white p-6 flex justify-between items-center">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-400 flex items-center gap-1.5">
                    <Shield size={12} /> Verified Program Manager
                  </span>
                  <h3 className="text-xl font-extrabold uppercase tracking-tight mt-0.5" style={displayFont}>
                    {recruiterData?.school} — Team Needs
                  </h3>
                </div>
                <button onClick={() => setShowNeedsModal(false)} className="text-slate-400 hover:text-white bg-white/10 p-2 rounded-full transition-colors">
                  <X size={18} />
                </button>
              </div>

              <div className="p-6 space-y-5">
                {!matchedCollegeDocId && (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs font-semibold text-amber-800">
                    No exact match found for <strong>{recruiterData?.school}</strong> in the Colleges directory yet. Verify the school name matches your directory entry.
                  </div>
                )}

                {/* Actively Recruiting Toggle */}
                <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-2xl p-4">
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900">Actively Recruiting Badge</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">Shows a live green badge on your school in the Colleges Directory.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActivelyRecruiting(!activelyRecruiting)}
                    className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 ${activelyRecruiting ? 'bg-emerald-500' : 'bg-slate-300'}`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${activelyRecruiting ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Add Position + Grad Year Need */}
                <div>
                  <label className="text-[10px] font-extrabold uppercase tracking-widest text-slate-500 block mb-2">
                    Add Position &amp; Class Needs
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={needYear}
                      onChange={(e) => setNeedYear(e.target.value)}
                      className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#00E5FF]"
                    >
                      {['2026', '2027', '2028', '2029', '2030', 'Transfer'].map((yr) => (
                        <option key={yr} value={yr}>{yr}</option>
                      ))}
                    </select>
                    <select
                      value={needPos}
                      onChange={(e) => setNeedPos(e.target.value)}
                      className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#00E5FF]"
                    >
                      {['QB', 'WR', 'RB', 'C', 'DB', 'LB', 'RUSHER', 'ATH'].map((pos) => (
                        <option key={pos} value={pos}>{pos}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const tag = `${needYear} ${needPos}`;
                        if (!recruitingNeeds.includes(tag)) {
                          setRecruitingNeeds([...recruitingNeeds, tag]);
                        }
                      }}
                      className="bg-slate-900 hover:bg-[#132F4C] text-white text-xs font-extrabold uppercase tracking-wider px-4 py-2.5 rounded-xl transition-colors"
                    >
                      + Add
                    </button>
                  </div>

                  {recruitingNeeds.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-3">
                      {recruitingNeeds.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1.5 bg-slate-100 text-[#007A99] border border-[#B8C4D0] px-3 py-1 rounded-full text-xs font-extrabold"
                        >
                          {tag}
                          <button
                            type="button"
                            onClick={() => setRecruitingNeeds(recruitingNeeds.filter((t) => t !== tag))}
                            className="hover:text-rose-600"
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Optional Recruiting Note */}
                <div>
                  <label className="text-[10px] font-extrabold uppercase tracking-widest text-slate-500 block mb-2">
                    Public Recruiting Note (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Hosting Fall Prospect Camp Oct 18 — 3.5+ GPA preferred"
                    value={recruitingNote}
                    onChange={(e) => setRecruitingNote(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:border-[#00E5FF]"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowNeedsModal(false)}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveTeamNeeds}
                    disabled={savingNeeds || !matchedCollegeDocId}
                    className="px-5 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider bg-[#0A192F] hover:bg-[#132F4C] disabled:bg-slate-300 text-white flex items-center gap-2 transition-colors"
                  >
                    {savingNeeds ? <Loader2 size={14} className="animate-spin" /> : <><Check size={14} /> Save &amp; Publish</>}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <TutorialModal
          isOpen={isTutorialOpen}
          onClose={handleCloseTutorial}
          role="recruiter"
          onActivateTab={setActiveTab}
        />

        {dropToast && (
          <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-5 py-3.5 rounded-2xl shadow-2xl border border-slate-700 flex items-center gap-2.5 text-xs font-extrabold uppercase tracking-wider animate-in fade-in">
            <Check size={15} className="text-emerald-400 shrink-0" />
            <span>{dropToast}</span>
          </div>
        )}
      </div>

      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.18, 0.67, 0.6, 1.22)' }}>
        <DragPreviewCard player={activeDrag?.player} />
      </DragOverlay>
    </DndContext>
  );
};