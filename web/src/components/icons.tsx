// Sada ikon aplikace: Phosphor Icons (https://phosphoricons.com, licence MIT), řez „regular“ (tenký obrys; dřív duotone, obrys + jemná
// výplň v barvě textu), který ladí s kartami nového vzhledu. Ikony se exportují pod názvy, které aplikace
// používala dřív (Lucide), takže stránky stačí importovat odsud. Nová ikona = jeden řádek níže.
// SSR varianta balíčku funguje v serverových i klientských komponentách.
import { forwardRef } from "react";
import type { Icon, IconProps, IconWeight } from "@phosphor-icons/react";
import * as P from "@phosphor-icons/react/ssr";

/** Typ ikony (dřív LucideIcon z lucide-react). */
export type LucideIcon = Icon;
export type AppIcon = Icon;

const WEIGHT: IconWeight = "regular"; // tenký obrys; duotone působil vygenerovaně

function make(C: Icon, name: string, weight: IconWeight = WEIGHT): Icon {
  // strokeWidth z dřívějších ikon Phosphor nepotřebuje (kreslí výplní), proto ho zahodíme
  const W = forwardRef<SVGSVGElement, IconProps & { strokeWidth?: number | string }>(({ strokeWidth: _sw, ...p }, ref) => ( // eslint-disable-line @typescript-eslint/no-unused-vars
    <C ref={ref} weight={weight} {...p} />
  ));
  W.displayName = name;
  return W as Icon;
}

// stav a upozornění
export const Activity = make(P.Pulse, "Activity");
export const AlertTriangle = make(P.Warning, "AlertTriangle");
export const TriangleAlert = make(P.Warning, "TriangleAlert");
export const CircleAlert = make(P.WarningCircle, "CircleAlert");
export const Bell = make(P.Bell, "Bell");
export const Sparkles = make(P.Sparkle, "Sparkles");
export const TrendingDown = make(P.TrendDown, "TrendingDown");
// šipky a ovládání (bez výplně, tučnější obrys)
export const ArrowDown = make(P.ArrowDown, "ArrowDown", "bold");
export const ArrowUp = make(P.ArrowUp, "ArrowUp", "bold");
export const ArrowLeftRight = make(P.ArrowsLeftRight, "ArrowLeftRight");
export const ChevronLeft = make(P.CaretLeft, "ChevronLeft", "bold");
export const ChevronRight = make(P.CaretRight, "ChevronRight", "bold");
export const ChevronsLeft = make(P.CaretDoubleLeft, "ChevronsLeft", "bold");
export const ChevronsRight = make(P.CaretDoubleRight, "ChevronsRight", "bold");
export const ChevronsUpDown = make(P.CaretUpDown, "ChevronsUpDown", "bold");
export const Minus = make(P.Minus, "Minus", "bold");
export const Plus = make(P.Plus, "Plus", "bold");
export const X = make(P.X, "X", "bold");
export const RotateCcw = make(P.ArrowCounterClockwise, "RotateCcw", "bold");
export const Maximize2 = make(P.CornersOut, "Maximize2");
export const ExternalLink = make(P.ArrowSquareOut, "ExternalLink");
export const SlidersHorizontal = make(P.Sliders, "SlidersHorizontal");
export const Search = make(P.MagnifyingGlass, "Search", "bold");
// kalendář a čas
export const CalendarDays = make(P.CalendarDots, "CalendarDays");
export const CalendarPlus = make(P.CalendarPlus, "CalendarPlus");
export const CalendarX = make(P.CalendarX, "CalendarX");
export const Clock3 = make(P.Clock, "Clock3");
// dokumenty a soubory
export const Braces = make(P.BracketsCurly, "Braces");
export const ClipboardCheck = make(P.ListChecks, "ClipboardCheck");
export const ClipboardCopy = make(P.Copy, "ClipboardCopy");
export const ClipboardList = make(P.ClipboardText, "ClipboardList");
export const CloudDownload = make(P.CloudArrowDown, "CloudDownload");
export const Download = make(P.DownloadSimple, "Download");
export const Upload = make(P.UploadSimple, "Upload");
export const FileDown = make(P.FileArrowDown, "FileDown");
export const FileUp = make(P.FileArrowUp, "FileUp");
export const FileInput = make(P.FileDashed, "FileInput");
export const FileImage = make(P.FileImage, "FileImage");
export const FilePenLine = make(P.NotePencil, "FilePenLine");
export const FilePlus2 = make(P.FilePlus, "FilePlus2");
export const FileSpreadsheet = make(P.FileXls, "FileSpreadsheet");
export const FileText = make(P.FileText, "FileText");
export const FileType2 = make(P.FileTxt, "FileType2");
export const FolderOpen = make(P.FolderOpen, "FolderOpen");
export const ImagePlus = make(P.ImageSquare, "ImagePlus");
export const Paperclip = make(P.Paperclip, "Paperclip");
export const Printer = make(P.Printer, "Printer");
export const ReceiptText = make(P.Receipt, "ReceiptText");
export const ScanText = make(P.Scan, "ScanText");
export const PencilLine = make(P.PencilSimpleLine, "PencilLine");
export const SquarePen = make(P.PencilSimple, "SquarePen");
export const Trash2 = make(P.Trash, "Trash2");
// klinika, pomůcky, lidé
export const Droplet = make(P.Drop, "Droplet");
export const FlaskConical = make(P.Flask, "FlaskConical");
export const Stethoscope = make(P.Stethoscope, "Stethoscope");
export const Syringe = make(P.Syringe, "Syringe");
export const Package = make(P.Package, "Package");
export const PackageCheck = make(P.CheckCircle, "PackageCheck");
export const Check = make(P.Check, "Check", "bold");
export const PackagePlus = make(P.PlusCircle, "PackagePlus");
export const PackageX = make(P.XCircle, "PackageX");
export const Users = make(P.Users, "Users");
export const UserRound = make(P.User, "UserRound");
export const UserCog = make(P.UserGear, "UserCog");
export const KeyRound = make(P.Key, "KeyRound");
// aplikace a zařízení
export const LayoutGrid = make(P.SquaresFour, "LayoutGrid");
export const LogOut = make(P.SignOut, "LogOut");
export const MessagesSquare = make(P.ChatsCircle, "MessagesSquare");
export const Monitor = make(P.Monitor, "Monitor");
export const Tablet = make(P.DeviceTablet, "Tablet");
export const Settings = make(P.Gear, "Settings");
export const Eye = make(P.Eye, "Eye");
export const Moon = make(P.Moon, "Moon");
export const Sun = make(P.Sun, "Sun");
export const Volume2 = make(P.SpeakerHigh, "Volume2");
export const VolumeX = make(P.SpeakerX, "VolumeX");
