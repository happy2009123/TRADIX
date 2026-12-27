//+------------------------------------------------------------------+
//|                                                    TRADIX_EA.mq5 |
//|                     TRADIX Customer-Side MetaTrader 5 Connector  |
//|                                         Zero-Cost HTTPS WebRequest|
//+------------------------------------------------------------------+
#property copyright "TRADIX / Meridian Trading Terminal"
#property version   "1.00"
#property strict

#include <Trade\Trade.mqh>

input string InpBackendUrl        = "https://your-tradix-domain.com/mt5"; // TRADIX Backend /mt5 Base URL
input string InpPairingCode       = "";                                    // Single-use Pairing Code (XXXX-XXXX)
input string InpDeviceToken       = "";                                    // Optional: Saved Device Token (auto-persisted)
input string InpDeviceId          = "";                                    // Optional Device Label
input int    InpHeartbeatSec      = 5;                                     // Heartbeat Interval (seconds)
input int    InpPollCommandsSec   = 2;                                     // Command Poll Interval (seconds)
input int    InpPositionSyncSec   = 5;                                     // Open Positions Sync Interval (seconds)
input int    InpSlippagePoints    = 25;                                    // Max Deviation (points)
input ulong  InpMagicNumber       = 202605;                                // EA Magic Number
input double InpMaxLocalVolume    = 5.0;                                   // Local Max Lot Guardrail
input int    InpMaxLocalOpenPos   = 10;                                    // Local Max Open Positions Guardrail
input bool   InpRequireLocalSL    = true;                                  // Local Require Stop-Loss on Opening Orders
input string InpAllowedSymbols    = "";                                    // Optional Local Allowed Symbols CSV

CTrade   g_trade;
string   g_baseUrl         = "";
string   g_deviceToken     = "";
string   g_accountId       = "";
string   g_deviceId        = "";
bool     g_emergencyStop   = false;
bool     g_authBlocked     = false;
datetime g_lastHeartbeat   = 0;
datetime g_lastCommandPoll = 0;
datetime g_lastPosSync     = 0;
datetime g_nextRetryAt     = 0;
int      g_backoffSec      = 0;
string   g_executedIds[];

const string DIR_PATH          = "TRADIX";
const string TOKEN_FILE        = "TRADIX\\device_token.txt";
const string ACCOUNT_FILE      = "TRADIX\\account_id.txt";
const string EXECUTED_IDS_FILE = "TRADIX\\executed_cmds.txt";

//+------------------------------------------------------------------+
//| Utility: Trim slashes and escape JSON strings                    |
//+------------------------------------------------------------------+
string TrimUrl(string url)
{
   StringTrimLeft(url);
   StringTrimRight(url);
   int len = StringLen(url);
   while(len > 0 && StringSubstr(url, len - 1, 1) == "/")
   {
      url = StringSubstr(url, 0, len - 1);
      len = StringLen(url);
   }
   return url;
}

string JsonEscape(string s)
{
   StringReplace(s, "\\", "\\\\");
   StringReplace(s, "\"", "\\\"");
   StringReplace(s, "\r", " ");
   StringReplace(s, "\n", " ");
   StringReplace(s, "\t", " ");
   return s;
}

string BoolJson(bool b)
{
   return b ? "true" : "false";
}

//+------------------------------------------------------------------+
//| Utility: File persistence in MQL5\Files\TRADIX                   |
//+------------------------------------------------------------------+
void SaveSmallFile(const string relPath, const string content)
{
   FolderCreate(DIR_PATH);
   int h = FileOpen(relPath, FILE_WRITE | FILE_TXT | FILE_ANSI);
   if(h != INVALID_HANDLE)
   {
      FileWriteString(h, content);
      FileClose(h);
   }
}

string LoadSmallFile(const string relPath)
{
   if(!FileIsExist(relPath)) return "";
   int h = FileOpen(relPath, FILE_READ | FILE_TXT | FILE_ANSI);
   if(h == INVALID_HANDLE) return "";
   string out = "";
   while(!FileIsEnding(h))
   {
      out += FileReadString(h);
   }
   FileClose(h);
   StringTrimLeft(out);
   StringTrimRight(out);
   return out;
}

void LoadExecutedCommandIds()
{
   ArrayResize(g_executedIds, 0);
   if(!FileIsExist(EXECUTED_IDS_FILE)) return;
   int h = FileOpen(EXECUTED_IDS_FILE, FILE_READ | FILE_TXT | FILE_ANSI);
   if(h == INVALID_HANDLE) return;
   while(!FileIsEnding(h))
   {
      string line = FileReadString(h);
      StringTrimLeft(line);
      StringTrimRight(line);
      if(StringLen(line) > 0)
      {
         int sz = ArraySize(g_executedIds);
         ArrayResize(g_executedIds, sz + 1);
         g_executedIds[sz] = line;
      }
   }
   FileClose(h);
}

bool IsCommandAlreadyProcessed(const string cmdId)
{
   int n = ArraySize(g_executedIds);
   for(int i = 0; i < n; i++)
   {
      if(g_executedIds[i] == cmdId) return true;
   }
   return false;
}

void MarkCommandProcessed(const string cmdId)
{
   if(StringLen(cmdId) == 0 || IsCommandAlreadyProcessed(cmdId)) return;
   int n = ArraySize(g_executedIds);
   ArrayResize(g_executedIds, n + 1);
   g_executedIds[n] = cmdId;

   // Keep bounded to most recent 400 command IDs
   int startIdx = 0;
   if(ArraySize(g_executedIds) > 400) startIdx = ArraySize(g_executedIds) - 400;

   FolderCreate(DIR_PATH);
   int h = FileOpen(EXECUTED_IDS_FILE, FILE_WRITE | FILE_TXT | FILE_ANSI);
   if(h != INVALID_HANDLE)
   {
      for(int i = startIdx; i < ArraySize(g_executedIds); i++)
      {
         FileWriteString(h, g_executedIds[i] + "\r\n");
      }
      FileClose(h);
   }
}

//+------------------------------------------------------------------+
//| Lightweight JSON extraction helpers (self-contained, zero deps)  |
//+------------------------------------------------------------------+
string JsonGetString(const string json, const string key)
{
   string pattern = "\"" + key + "\"";
   int pos = StringFind(json, pattern);
   if(pos < 0) return "";
   int colon = StringFind(json, ":", pos + StringLen(pattern));
   if(colon < 0) return "";
   int i = colon + 1;
   int len = StringLen(json);
   while(i < len)
   {
      ushort ch = StringGetCharacter(json, i);
      if(ch != ' ' && ch != '\t' && ch != '\r' && ch != '\n') break;
      i++;
   }
   if(i >= len || StringGetCharacter(json, i) != '"') return "";
   i++;
   string out = "";
   while(i < len)
   {
      ushort ch = StringGetCharacter(json, i);
      if(ch == '\\' && i + 1 < len)
      {
         out += StringSubstr(json, i + 1, 1);
         i += 2;
         continue;
      }
      if(ch == '"') break;
      out += ShortToString(ch);
      i++;
   }
   return out;
}

string JsonGetRawScalar(const string json, const string key)
{
   string pattern = "\"" + key + "\"";
   int pos = StringFind(json, pattern);
   if(pos < 0) return "";
   int colon = StringFind(json, ":", pos + StringLen(pattern));
   if(colon < 0) return "";
   int i = colon + 1;
   int len = StringLen(json);
   while(i < len)
   {
      ushort ch = StringGetCharacter(json, i);
      if(ch != ' ' && ch != '\t' && ch != '\r' && ch != '\n') break;
      i++;
   }
   int start = i;
   while(i < len)
   {
      ushort ch = StringGetCharacter(json, i);
      if(ch == ',' || ch == '}' || ch == ']' || ch == ' ' || ch == '\r' || ch == '\n') break;
      i++;
   }
   if(i <= start) return "";
   return StringSubstr(json, start, i - start);
}

double JsonGetDouble(const string json, const string key, const double fallback = 0.0)
{
   string raw = JsonGetRawScalar(json, key);
   if(StringLen(raw) == 0 || raw == "null") return fallback;
   return StringToDouble(raw);
}

long JsonGetLong(const string json, const string key, const long fallback = 0)
{
   string raw = JsonGetRawScalar(json, key);
   if(StringLen(raw) == 0 || raw == "null") return fallback;
   return StringToInteger(raw);
}

bool JsonGetBool(const string json, const string key, const bool fallback = false)
{
   string raw = JsonGetRawScalar(json, key);
   if(raw == "true") return true;
   if(raw == "false") return false;
   return fallback;
}

int SplitJsonArrayObjects(const string json, const string arrayKey, string &objectsOut[])
{
   ArrayResize(objectsOut, 0);
   string pattern = "\"" + arrayKey + "\"";
   int keyPos = StringFind(json, pattern);
   if(keyPos < 0) return 0;
   int arrStart = StringFind(json, "[", keyPos + StringLen(pattern));
   if(arrStart < 0) return 0;

   int len = StringLen(json);
   int depth = 0;
   bool inQuotes = false;
   int objStart = -1;

   for(int i = arrStart + 1; i < len; i++)
   {
      ushort ch = StringGetCharacter(json, i);
      if(ch == '\\' && inQuotes) { i++; continue; }
      if(ch == '"') { inQuotes = !inQuotes; continue; }
      if(inQuotes) continue;

      if(ch == '{')
      {
         if(depth == 0) objStart = i;
         depth++;
      }
      else if(ch == '}')
      {
         depth--;
         if(depth == 0 && objStart >= 0)
         {
            int sz = ArraySize(objectsOut);
            ArrayResize(objectsOut, sz + 1);
            objectsOut[sz] = StringSubstr(json, objStart, i - objStart + 1);
            objStart = -1;
         }
      }
      else if(ch == ']' && depth == 0)
      {
         break;
      }
   }
   return ArraySize(objectsOut);
}

//+------------------------------------------------------------------+
//| HTTPS WebRequest Wrapper                                         |
//+------------------------------------------------------------------+
int HttpRequest(const string method, const string path, const string body, string &respBody)
{
   if(StringFind(g_baseUrl, "https://") != 0)
   {
      Print("[TRADIX] Security Error: InpBackendUrl must start with https://");
      g_authBlocked = true;
      return -1;
   }

   string url = g_baseUrl + path;
   string headers = "Content-Type: application/json\r\nAccept: application/json\r\n";
   if(StringLen(g_deviceToken) > 0)
   {
      headers += "X-Device-Token: " + g_deviceToken + "\r\n";
   }

   char postData[];
   char resultData[];
   string respHeaders = "";
   if(StringLen(body) > 0)
   {
      StringToCharArray(body, postData, 0, WHOLE_ARRAY, CP_UTF8);
      // Remove null terminator appended by StringToCharArray
      int sz = ArraySize(postData);
      if(sz > 0 && postData[sz - 1] == 0) ArrayResize(postData, sz - 1);
   }
   else
   {
      ArrayResize(postData, 0);
   }

   ResetLastError();
   int code = WebRequest(method, url, headers, 7000, postData, resultData, respHeaders);
   if(code == -1)
   {
      int err = GetLastError();
      PrintFormat("[TRADIX] WebRequest failed (%s %s), MT5 err=%d. Ensure %s is added to Tools->Options->Expert Advisors->Allow WebRequest.",
                  method, path, err, g_baseUrl);
      return -1;
   }

   respBody = CharArrayToString(resultData, 0, WHOLE_ARRAY, CP_UTF8);
   return code;
}

void RecordNetworkFailure()
{
   if(g_backoffSec <= 0) g_backoffSec = 2;
   else g_backoffSec = MathMin(60, g_backoffSec * 2);
   g_nextRetryAt = TimeLocal() + g_backoffSec;
}

void ResetBackoff()
{
   g_backoffSec = 0;
   g_nextRetryAt = 0;
}

//+------------------------------------------------------------------+
//| Pairing, Heartbeat, and Position Sync                            |
//+------------------------------------------------------------------+
bool AttemptPair()
{
   if(StringLen(InpPairingCode) < 6) return false;

   string maskedLogin = IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN));
   bool isDemo = (AccountInfoInteger(ACCOUNT_TRADE_MODE) == ACCOUNT_TRADE_MODE_DEMO);
   bool tradeAllowed = (bool)TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) &&
                       (bool)AccountInfoInteger(ACCOUNT_TRADE_EXPERT);

   string payload = StringFormat(
      "{\"pairingCode\":\"%s\",\"deviceId\":\"%s\",\"login\":\"%s\",\"broker\":\"%s\",\"server\":\"%s\","
      "\"currency\":\"%s\",\"leverage\":%I64d,\"balance\":%.2f,\"equity\":%.2f,\"margin\":%.2f,"
      "\"freeMargin\":%.2f,\"isDemo\":%s,\"tradeAllowed\":%s,\"eaVersion\":\"1.0.0\"}",
      JsonEscape(InpPairingCode),
      JsonEscape(g_deviceId),
      JsonEscape(maskedLogin),
      JsonEscape(AccountInfoString(ACCOUNT_COMPANY)),
      JsonEscape(AccountInfoString(ACCOUNT_SERVER)),
      JsonEscape(AccountInfoString(ACCOUNT_CURRENCY)),
      AccountInfoInteger(ACCOUNT_LEVERAGE),
      AccountInfoDouble(ACCOUNT_BALANCE),
      AccountInfoDouble(ACCOUNT_EQUITY),
      AccountInfoDouble(ACCOUNT_MARGIN),
      AccountInfoDouble(ACCOUNT_MARGIN_FREE),
      BoolJson(isDemo),
      BoolJson(tradeAllowed)
   );

   string resp = "";
   int status = HttpRequest("POST", "/pair", payload, resp);
   if(status == 200)
   {
      string token = JsonGetString(resp, "deviceToken");
      string accId = JsonGetString(resp, "accountId");
      if(StringLen(token) > 10 && StringLen(accId) > 0)
      {
         g_deviceToken = token;
         g_accountId   = accId;
         SaveSmallFile(TOKEN_FILE, g_deviceToken);
         SaveSmallFile(ACCOUNT_FILE, g_accountId);
         ResetBackoff();
         PrintFormat("[TRADIX] Paired successfully with accountId=%s (token stored locally).", g_accountId);
         return true;
      }
   }
   else if(status == 401 || status == 400)
   {
      PrintFormat("[TRADIX] Pairing rejected (%d): %s", status, JsonGetString(resp, "error"));
      g_authBlocked = true;
      return false;
   }

   RecordNetworkFailure();
   return false;
}

void SendHeartbeat()
{
   bool isDemo = (AccountInfoInteger(ACCOUNT_TRADE_MODE) == ACCOUNT_TRADE_MODE_DEMO);
   bool tradeAllowed = (bool)TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) &&
                       (bool)MQLInfoInteger(MQL_TRADE_ALLOWED) &&
                       (bool)AccountInfoInteger(ACCOUNT_TRADE_EXPERT);

   string payload = StringFormat(
      "{\"broker\":\"%s\",\"server\":\"%s\",\"login\":\"%I64d\",\"currency\":\"%s\",\"leverage\":%I64d,"
      "\"balance\":%.2f,\"equity\":%.2f,\"margin\":%.2f,\"freeMargin\":%.2f,\"isDemo\":%s,"
      "\"tradeAllowed\":%s,\"eaVersion\":\"1.0.0\"}",
      JsonEscape(AccountInfoString(ACCOUNT_COMPANY)),
      JsonEscape(AccountInfoString(ACCOUNT_SERVER)),
      AccountInfoInteger(ACCOUNT_LOGIN),
      JsonEscape(AccountInfoString(ACCOUNT_CURRENCY)),
      AccountInfoInteger(ACCOUNT_LEVERAGE),
      AccountInfoDouble(ACCOUNT_BALANCE),
      AccountInfoDouble(ACCOUNT_EQUITY),
      AccountInfoDouble(ACCOUNT_MARGIN),
      AccountInfoDouble(ACCOUNT_MARGIN_FREE),
      BoolJson(isDemo),
      BoolJson(tradeAllowed)
   );

   string resp = "";
   int status = HttpRequest("POST", "/heartbeat", payload, resp);
   if(status == 200)
   {
      g_emergencyStop = JsonGetBool(resp, "emergencyStop", g_emergencyStop);
      string accFromServer = JsonGetString(resp, "accountId");
      if(StringLen(accFromServer) > 0 && StringLen(g_accountId) == 0)
      {
         g_accountId = accFromServer;
         SaveSmallFile(ACCOUNT_FILE, g_accountId);
      }
      ResetBackoff();
   }
   else if(status == 401 || status == 409)
   {
      PrintFormat("[TRADIX] Token revoked or account disconnected (%d). Halting EA polling.", status);
      g_authBlocked = true;
   }
   else
   {
      RecordNetworkFailure();
   }
}

void SyncPositions()
{
   string items = "";
   int total = PositionsTotal();
   for(int i = 0; i < total; i++)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0 || !PositionSelectByTicket(ticket)) continue;

      string sym     = PositionGetString(POSITION_SYMBOL);
      long   ptype   = PositionGetInteger(POSITION_TYPE);
      string side    = (ptype == POSITION_TYPE_SELL) ? "sell" : "buy";
      double vol     = PositionGetDouble(POSITION_VOLUME);
      double openPx  = PositionGetDouble(POSITION_PRICE_OPEN);
      double curPx   = PositionGetDouble(POSITION_PRICE_CURRENT);
      double sl      = PositionGetDouble(POSITION_SL);
      double tp      = PositionGetDouble(POSITION_TP);
      double profit  = PositionGetDouble(POSITION_PROFIT);
      double swap    = PositionGetDouble(POSITION_SWAP);
      long   magic   = PositionGetInteger(POSITION_MAGIC);
      long   openSec = PositionGetInteger(POSITION_TIME);
      string comment = PositionGetString(POSITION_COMMENT);

      if(StringLen(items) > 0) items += ",";
      items += StringFormat(
         "{\"id\":\"%I64u\",\"ticket\":\"%I64u\",\"symbol\":\"%s\",\"side\":\"%s\","
         "\"volume\":%.4f,\"openPrice\":%.6f,\"currentPrice\":%.6f,\"stopLoss\":%.6f,"
         "\"takeProfit\":%.6f,\"profit\":%.2f,\"swap\":%.2f,\"magic\":%I64d,"
         "\"openTime\":\"%s\",\"comment\":\"%s\"}",
         ticket, ticket, JsonEscape(sym), side, vol, openPx, curPx, sl, tp,
         profit, swap, magic, TimeToString((datetime)openSec, TIME_DATE | TIME_SECONDS), JsonEscape(comment)
      );
   }

   string payload = "{\"positions\":[" + items + "]}";
   string resp = "";
   int status = HttpRequest("POST", "/positions", payload, resp);
   if(status == 200) ResetBackoff();
   else if(status == 401 || status == 409) g_authBlocked = true;
}

//+------------------------------------------------------------------+
//| Local Validation & Command Execution                             |
//+------------------------------------------------------------------+
bool IsSymbolLocallyAllowed(const string sym)
{
   string list = InpAllowedSymbols;
   StringTrimLeft(list);
   StringTrimRight(list);
   if(StringLen(list) == 0) return true;

   string upperSym = sym;
   StringToUpper(upperSym);
   string parts[];
   int count = StringSplit(list, ',', parts);
   for(int i = 0; i < count; i++)
   {
      string item = parts[i];
      StringTrimLeft(item);
      StringTrimRight(item);
      StringToUpper(item);
      if(item == "*" || item == upperSym) return true;
   }
   return false;
}

void SendCommandAck(const string cmdId, const bool accepted, const string reason)
{
   string payload = StringFormat(
      "{\"commandId\":\"%s\",\"accepted\":%s,\"reason\":\"%s\"}",
      JsonEscape(cmdId), BoolJson(accepted), JsonEscape(reason)
   );
   string resp = "";
   HttpRequest("POST", "/commands/ack", payload, resp);
}

void ReportExecution(const string cmdId, const string symbol, const string statusStr,
                     const double filledVol, const double fillPx, const uint retcode,
                     const ulong orderId, const ulong dealOrPosId, const string errMsg)
{
   string payload = StringFormat(
      "{\"commandId\":\"%s\",\"symbol\":\"%s\",\"status\":\"%s\",\"filledVolume\":%.4f,"
      "\"fillPrice\":%.6f,\"retcode\":%u,\"brokerOrderId\":\"%I64u\",\"brokerPositionId\":\"%I64u\","
      "\"errorMessage\":\"%s\"}",
      JsonEscape(cmdId), JsonEscape(symbol), JsonEscape(statusStr), filledVol, fillPx,
      retcode, orderId, dealOrPosId, JsonEscape(errMsg)
   );
   string resp = "";
   HttpRequest("POST", "/executions", payload, resp);
}

ENUM_ORDER_TYPE_FILLING ResolveFillingMode(const string symbol)
{
   long mode = SymbolInfoInteger(symbol, SYMBOL_FILLING_MODE);
   if((mode & SYMBOL_FILLING_IOC) == SYMBOL_FILLING_IOC) return ORDER_FILLING_IOC;
   if((mode & SYMBOL_FILLING_FOK) == SYMBOL_FILLING_FOK) return ORDER_FILLING_FOK;
   return ORDER_FILLING_RETURN;
}

void ProcessSingleCommand(const string obj)
{
   string cmdId      = JsonGetString(obj, "commandId");
   string cmdAccId   = JsonGetString(obj, "accountId");
   string action     = JsonGetString(obj, "action");
   string symbol     = JsonGetString(obj, "symbol");
   string comment    = JsonGetString(obj, "comment");
   string posIdStr   = JsonGetString(obj, "positionId");
   string ordIdStr   = JsonGetString(obj, "orderId");
   double volume     = JsonGetDouble(obj, "volume", 0.0);
   double price      = JsonGetDouble(obj, "price", 0.0);
   double sl         = JsonGetDouble(obj, "stopLoss", 0.0);
   double tp         = JsonGetDouble(obj, "takeProfit", 0.0);
   long   expiresMs  = JsonGetLong(obj, "expiresAt", 0);

   if(StringLen(cmdId) == 0) return;
   if(IsCommandAlreadyProcessed(cmdId)) return; // Duplicate guard across restarts

   if(StringLen(g_accountId) > 0 && cmdAccId != g_accountId)
   {
      SendCommandAck(cmdId, false, "Account ID mismatch.");
      MarkCommandProcessed(cmdId);
      return;
   }

   if(g_emergencyStop)
   {
      SendCommandAck(cmdId, false, "Emergency stop active on EA.");
      MarkCommandProcessed(cmdId);
      return;
   }

   long nowMs = (long)TimeGMT() * 1000;
   if(expiresMs > 0 && expiresMs < nowMs)
   {
      SendCommandAck(cmdId, false, "Command expired before MT5 execution.");
      ReportExecution(cmdId, symbol, "rejected", 0.0, 0.0, 0, 0, 0, "Expired on terminal clock");
      MarkCommandProcessed(cmdId);
      return;
   }

   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) ||
      !MQLInfoInteger(MQL_TRADE_ALLOWED) ||
      !AccountInfoInteger(ACCOUNT_TRADE_EXPERT))
   {
      SendCommandAck(cmdId, false, "Algo Trading is disabled in MT5 terminal.");
      ReportExecution(cmdId, symbol, "rejected", 0.0, 0.0, 0, 0, 0, "MT5 Algo Trading disabled");
      MarkCommandProcessed(cmdId);
      return;
   }

   if(StringLen(comment) == 0) comment = "TRADIX";

   // Closing, modifying, or cancelling existing broker items
   if(action == "CLOSE_POSITION")
   {
      ulong ticket = (ulong)StringToInteger(posIdStr);
      SendCommandAck(cmdId, true, "Accepted");
      MarkCommandProcessed(cmdId);
      g_trade.SetDeviationInPoints(InpSlippagePoints);
      bool ok = g_trade.PositionClose(ticket, InpSlippagePoints);
      uint rc = g_trade.ResultRetcode();
      ReportExecution(cmdId, symbol, ok ? "filled" : "rejected", g_trade.ResultVolume(),
                      g_trade.ResultPrice(), rc, g_trade.ResultOrder(), ticket,
                      ok ? "" : g_trade.ResultRetcodeDescription());
      SyncPositions();
      return;
   }

   if(action == "MODIFY_POSITION")
   {
      ulong ticket = (ulong)StringToInteger(posIdStr);
      SendCommandAck(cmdId, true, "Accepted");
      MarkCommandProcessed(cmdId);
      bool ok = g_trade.PositionModify(ticket, sl, tp);
      uint rc = g_trade.ResultRetcode();
      ReportExecution(cmdId, symbol, ok ? "filled" : "rejected", 0.0, 0.0, rc,
                      g_trade.ResultOrder(), ticket, ok ? "" : g_trade.ResultRetcodeDescription());
      SyncPositions();
      return;
   }

   if(action == "CANCEL_ORDER")
   {
      ulong ticket = (ulong)StringToInteger(ordIdStr);
      SendCommandAck(cmdId, true, "Accepted");
      MarkCommandProcessed(cmdId);
      bool ok = g_trade.OrderDelete(ticket);
      uint rc = g_trade.ResultRetcode();
      ReportExecution(cmdId, symbol, ok ? "filled" : "rejected", 0.0, 0.0, rc,
                      ticket, 0, ok ? "" : g_trade.ResultRetcodeDescription());
      return;
   }

   // Opening order validations
   if(!SymbolSelect(symbol, true))
   {
      SendCommandAck(cmdId, false, "Symbol not found in Market Watch.");
      ReportExecution(cmdId, symbol, "rejected", 0.0, 0.0, 0, 0, 0, "Invalid broker symbol");
      MarkCommandProcessed(cmdId);
      return;
   }

   if(!IsSymbolLocallyAllowed(symbol))
   {
      SendCommandAck(cmdId, false, "Symbol blocked by local EA allowlist.");
      ReportExecution(cmdId, symbol, "rejected", 0.0, 0.0, 0, 0, 0, "Blocked by InpAllowedSymbols");
      MarkCommandProcessed(cmdId);
      return;
   }

   if(volume <= 0.0 || volume > InpMaxLocalVolume)
   {
      SendCommandAck(cmdId, false, "Volume exceeds InpMaxLocalVolume.");
      ReportExecution(cmdId, symbol, "rejected", 0.0, 0.0, 0, 0, 0, "Volume exceeds local cap");
      MarkCommandProcessed(cmdId);
      return;
   }

   if(PositionsTotal() >= InpMaxLocalOpenPos)
   {
      SendCommandAck(cmdId, false, "Local max open positions limit reached.");
      ReportExecution(cmdId, symbol, "rejected", 0.0, 0.0, 0, 0, 0, "Max local open positions reached");
      MarkCommandProcessed(cmdId);
      return;
   }

   if(InpRequireLocalSL && sl <= 0.0)
   {
      SendCommandAck(cmdId, false, "Local risk guardrail requires Stop Loss.");
      ReportExecution(cmdId, symbol, "rejected", 0.0, 0.0, 0, 0, 0, "Stop Loss required by EA");
      MarkCommandProcessed(cmdId);
      return;
   }

   int digits = (int)SymbolInfoInteger(symbol, SYMBOL_DIGITS);
   double slNorm = (sl > 0.0) ? NormalizeDouble(sl, digits) : 0.0;
   double tpNorm = (tp > 0.0) ? NormalizeDouble(tp, digits) : 0.0;
   double pxNorm = (price > 0.0) ? NormalizeDouble(price, digits) : 0.0;

   SendCommandAck(cmdId, true, "Accepted for execution");
   MarkCommandProcessed(cmdId);

   g_trade.SetExpertMagicNumber(InpMagicNumber);
   g_trade.SetDeviationInPoints(InpSlippagePoints);
   g_trade.SetTypeFilling(ResolveFillingMode(symbol));

   bool ok = false;
   if(action == "BUY")
      ok = g_trade.Buy(volume, symbol, 0.0, slNorm, tpNorm, comment);
   else if(action == "SELL")
      ok = g_trade.Sell(volume, symbol, 0.0, slNorm, tpNorm, comment);
   else if(action == "BUY_LIMIT")
      ok = g_trade.BuyLimit(volume, pxNorm, symbol, slNorm, tpNorm, ORDER_TIME_GTC, 0, comment);
   else if(action == "SELL_LIMIT")
      ok = g_trade.SellLimit(volume, pxNorm, symbol, slNorm, tpNorm, ORDER_TIME_GTC, 0, comment);
   else if(action == "BUY_STOP")
      ok = g_trade.BuyStop(volume, pxNorm, symbol, slNorm, tpNorm, ORDER_TIME_GTC, 0, comment);
   else if(action == "SELL_STOP")
      ok = g_trade.SellStop(volume, pxNorm, symbol, slNorm, tpNorm, ORDER_TIME_GTC, 0, comment);

   uint rc = g_trade.ResultRetcode();
   bool executed = ok && (rc == TRADE_RETCODE_DONE || rc == TRADE_RETCODE_PLACED || rc == TRADE_RETCODE_DONE_PARTIAL);
   ReportExecution(
      cmdId,
      symbol,
      executed ? "filled" : "rejected",
      executed ? g_trade.ResultVolume() : 0.0,
      g_trade.ResultPrice(),
      rc,
      g_trade.ResultOrder(),
      g_trade.ResultDeal(),
      executed ? "" : g_trade.ResultRetcodeDescription()
   );

   if(executed) SyncPositions();
}

void PollCommands()
{
   string resp = "";
   int status = HttpRequest("GET", "/commands", "", resp);
   if(status == 200)
   {
      g_emergencyStop = JsonGetBool(resp, "emergencyStop", g_emergencyStop);
      if(g_emergencyStop)
      {
         ResetBackoff();
         return;
      }

      string cmdObjects[];
      int count = SplitJsonArrayObjects(resp, "commands", cmdObjects);
      for(int i = 0; i < count; i++)
      {
         ProcessSingleCommand(cmdObjects[i]);
      }
      ResetBackoff();
   }
   else if(status == 401 || status == 409)
   {
      PrintFormat("[TRADIX] Authorization error polling commands (%d). Halting EA.", status);
      g_authBlocked = true;
   }
   else
   {
      RecordNetworkFailure();
   }
}

//+------------------------------------------------------------------+
//| MQL5 Lifecycle Handlers                                          |
//+------------------------------------------------------------------+
int OnInit()
{
   g_baseUrl = TrimUrl(InpBackendUrl);
   g_deviceId = InpDeviceId;
   StringTrimLeft(g_deviceId);
   StringTrimRight(g_deviceId);
   if(StringLen(g_deviceId) == 0)
   {
      long login = AccountInfoInteger(ACCOUNT_LOGIN);
      g_deviceId = "mt5-win-" + IntegerToString(login % 10000);
   }

   g_deviceToken = InpDeviceToken;
   StringTrimLeft(g_deviceToken);
   StringTrimRight(g_deviceToken);
   if(StringLen(g_deviceToken) == 0)
   {
      g_deviceToken = LoadSmallFile(TOKEN_FILE);
   }
   g_accountId = LoadSmallFile(ACCOUNT_FILE);
   LoadExecutedCommandIds();

   g_authBlocked   = false;
   g_emergencyStop = false;
   g_lastHeartbeat = 0;
   g_lastCommandPoll = 0;
   g_lastPosSync   = 0;

   EventSetTimer(1);
   PrintFormat("[TRADIX] EA v1.00 initialized (non-blocking OnTimer). Endpoint=%s", g_baseUrl);
   return(INIT_SUCCEEDED);
}

void OnDeinit(const int reason)
{
   EventKillTimer();

   // Safe shutdown: report disconnect ONLY when EA is removed or terminal closed,
   // NOT on timeframe change / parameter update / recompile.
   if(reason == REASON_REMOVE || reason == REASON_CLOSE || reason == REASON_PROGRAM)
   {
      if(StringLen(g_deviceToken) > 0 && !g_authBlocked)
      {
         string resp = "";
         HttpRequest("POST", "/disconnect", "{\"reason\":\"ea_shutdown\"}", resp);
         Print("[TRADIX] Safe shutdown disconnect reported to backend.");
      }
   }
}

void OnTick()
{
   // Intentionally non-blocking: zero WebRequest calls in the tick loop.
}

void OnTimer()
{
   if(g_authBlocked) return;
   datetime now = TimeLocal();
   if(g_nextRetryAt > 0 && now < g_nextRetryAt) return;

   if(StringLen(g_deviceToken) == 0)
   {
      if(StringLen(InpPairingCode) >= 6)
      {
         AttemptPair();
      }
      return;
   }

   if(g_lastHeartbeat == 0 || (now - g_lastHeartbeat) >= MathMax(2, InpHeartbeatSec))
   {
      g_lastHeartbeat = now;
      SendHeartbeat();
      if(g_authBlocked) return;
   }

   if(g_lastPosSync == 0 || (now - g_lastPosSync) >= MathMax(2, InpPositionSyncSec))
   {
      g_lastPosSync = now;
      SyncPositions();
      if(g_authBlocked) return;
   }

   if(!g_emergencyStop && (g_lastCommandPoll == 0 || (now - g_lastCommandPoll) >= MathMax(1, InpPollCommandsSec)))
   {
      g_lastCommandPoll = now;
      PollCommands();
   }
}
//+------------------------------------------------------------------+
