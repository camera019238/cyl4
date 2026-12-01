using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace CifrasYLetrasTV
{
    internal static class Program
    {
        private static readonly Dictionary<string, byte[]> Assets =
            new Dictionary<string, byte[]>(StringComparer.OrdinalIgnoreCase);

        private static readonly Dictionary<string, string> MimeTypes =
            new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                { ".html", "text/html; charset=utf-8" },
                { ".js", "application/javascript; charset=utf-8" },
                { ".mjs", "application/javascript; charset=utf-8" },
                { ".css", "text/css; charset=utf-8" },
                { ".txt", "text/plain; charset=utf-8" },
                { ".json", "application/json; charset=utf-8" },
                { ".webmanifest", "application/manifest+json; charset=utf-8" },
                { ".svg", "image/svg+xml" },
                { ".png", "image/png" },
                { ".ico", "image/x-icon" },
                { ".mp3", "audio/mpeg" },
                { ".mp4", "video/mp4" }
            };

        private static string _appDataDir = "";

        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            try
            {
                ServicePointManager.SecurityProtocol =
                    (SecurityProtocolType)3072 |
                    (SecurityProtocolType)768 |
                    SecurityProtocolType.Tls;
            }
            catch
            {
            }

            _appDataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "CifrasYLetrasTV"
            );
            string portFile = Path.Combine(_appDataDir, "active.url");

            bool createdNew;
            using (Mutex singleton = new Mutex(true, "CifrasYLetrasTV_Desktop_Singleton", out createdNew))
            {
                if (!createdNew)
                {
                    if (File.Exists(portFile))
                    {
                        string existingUrl = File.ReadAllText(portFile, Encoding.UTF8).Trim();
                        if (!string.IsNullOrEmpty(existingUrl))
                        {
                            LaunchBrowserApp(existingUrl, _appDataDir, false);
                            return;
                        }
                    }
                }

                if (!LoadAssets())
                {
                    MessageBox.Show(
                        "No se encontraron los archivos internos de Cifras y Letras TV.\nVuelve a ejecutar GENERAR_EJECUTABLE_WINDOWS.bat.",
                        "Cifras y Letras TV",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    return;
                }

                int port = FindFreePort();
                string url = string.Format("http://127.0.0.1:{0}/", port);

                try
                {
                    Directory.CreateDirectory(_appDataDir);
                    File.WriteAllText(portFile, url, Encoding.UTF8);
                }
                catch
                {
                }

                HttpListener listener = new HttpListener();
                listener.Prefixes.Add(url);

                try
                {
                    listener.IgnoreWriteExceptions = true;
                }
                catch
                {
                }

                try
                {
                    listener.Start();
                }
                catch (Exception ex)
                {
                    MessageBox.Show(
                        "No se pudo iniciar el servidor local: " + ex.Message,
                        "Cifras y Letras TV",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    return;
                }

                Thread serverThread = new Thread(delegate() { ServeLoop(listener); });
                serverThread.IsBackground = true;
                serverThread.Start();

                try
                {
                    Stopwatch sw = Stopwatch.StartNew();
                    bool waited = LaunchBrowserApp(url, _appDataDir, true);
                    sw.Stop();

                    // If browser failed to open or handed off immediately to an existing instance (< 3s),
                    // keep the local HTTP/API server alive with a sleek studio control window.
                    if (!waited || sw.ElapsedMilliseconds < 3000)
                    {
                        RunControlForm(url);
                    }
                }
                finally
                {
                    try { listener.Stop(); } catch { }
                    try { listener.Close(); } catch { }
                    try
                    {
                        if (File.Exists(portFile)) File.Delete(portFile);
                    }
                    catch
                    {
                    }
                }
            }
        }

        private static bool LoadAssets()
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            Stream resStream = asm.GetManifestResourceStream("app.zip");
            if (resStream == null)
            {
                string[] names = asm.GetManifestResourceNames();
                foreach (string n in names)
                {
                    if (n.EndsWith("app.zip", StringComparison.OrdinalIgnoreCase))
                    {
                        resStream = asm.GetManifestResourceStream(n);
                        break;
                    }
                }
            }
            if (resStream != null)
            {
                using (resStream)
                using (ZipArchive archive = new ZipArchive(resStream, ZipArchiveMode.Read))
                {
                    foreach (ZipArchiveEntry entry in archive.Entries)
                    {
                        if (string.IsNullOrEmpty(entry.Name)) continue;
                        string key = entry.FullName.Replace('\\', '/').TrimStart('/');
                        using (Stream entryStream = entry.Open())
                        using (MemoryStream ms = new MemoryStream())
                        {
                            entryStream.CopyTo(ms);
                            byte[] data = ms.ToArray();
                            Assets[key] = data;
                            if (key.StartsWith("app/", StringComparison.OrdinalIgnoreCase))
                            {
                                Assets[key.Substring(4)] = data;
                            }
                            else if (key.StartsWith("dist/", StringComparison.OrdinalIgnoreCase))
                            {
                                Assets[key.Substring(5)] = data;
                            }
                        }
                    }
                }
                return Assets.ContainsKey("index.html");
            }

            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string appDir = Path.Combine(baseDir, "app");
            if (!Directory.Exists(appDir)) appDir = Path.Combine(baseDir, "dist");
            if (!Directory.Exists(appDir)) appDir = baseDir;
            if (!File.Exists(Path.Combine(appDir, "index.html"))) return false;

            string[] files = Directory.GetFiles(appDir, "*", SearchOption.AllDirectories);
            foreach (string file in files)
            {
                string rel = file.Substring(appDir.Length).Replace('\\', '/').TrimStart('/');
                byte[] data = File.ReadAllBytes(file);
                Assets[rel] = data;
                if (rel.StartsWith("app/", StringComparison.OrdinalIgnoreCase))
                {
                    Assets[rel.Substring(4)] = data;
                }
                else if (rel.StartsWith("dist/", StringComparison.OrdinalIgnoreCase))
                {
                    Assets[rel.Substring(5)] = data;
                }
            }
            return Assets.ContainsKey("index.html");
        }

        private static int FindFreePort()
        {
            TcpListener tcp = new TcpListener(IPAddress.Loopback, 0);
            tcp.Start();
            int port = ((IPEndPoint)tcp.LocalEndpoint).Port;
            tcp.Stop();
            return port;
        }

        private static void ServeLoop(HttpListener listener)
        {
            while (listener.IsListening)
            {
                try
                {
                    HttpListenerContext ctx = listener.GetContext();
                    ThreadPool.QueueUserWorkItem(delegate(object state)
                    {
                        HandleRequest((HttpListenerContext)state);
                    }, ctx);
                }
                catch
                {
                    break;
                }
            }
        }

        private static void SendJson(HttpListenerContext ctx, int statusCode, object payload)
        {
            JavaScriptSerializer js = new JavaScriptSerializer();
            js.MaxJsonLength = 4 * 1024 * 1024;
            string json = js.Serialize(payload);
            byte[] bytes = Encoding.UTF8.GetBytes(json);

            ctx.Response.StatusCode = statusCode;
            ctx.Response.ContentType = "application/json; charset=utf-8";
            ctx.Response.Headers["Cache-Control"] = "no-store";
            ctx.Response.ContentLength64 = bytes.Length;
            ctx.Response.OutputStream.Write(bytes, 0, bytes.Length);
            ctx.Response.OutputStream.Close();
        }

        private static string ReadBodyString(HttpListenerRequest req)
        {
            using (StreamReader reader = new StreamReader(req.InputStream, Encoding.UTF8))
            {
                return reader.ReadToEnd();
            }
        }

        private static string ResolveGeminiApiKey()
        {
            string envKey = Environment.GetEnvironmentVariable("GEMINI_API_KEY");
            if (!string.IsNullOrEmpty(envKey) && !string.IsNullOrEmpty(envKey.Trim()))
            {
                return envKey.Trim();
            }

            string exeDir = AppDomain.CurrentDomain.BaseDirectory;
            string[] candidateFiles = new string[]
            {
                Path.Combine(exeDir, "gemini.key"),
                Path.Combine(exeDir, ".env"),
                Path.Combine(_appDataDir, "gemini.key"),
                Path.Combine(_appDataDir, ".env")
            };

            foreach (string filePath in candidateFiles)
            {
                try
                {
                    if (!File.Exists(filePath)) continue;
                    string content = File.ReadAllText(filePath, Encoding.UTF8).Trim();
                    if (string.IsNullOrEmpty(content)) continue;

                    if (filePath.EndsWith(".env", StringComparison.OrdinalIgnoreCase))
                    {
                        string[] lines = content.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                        foreach (string rawLine in lines)
                        {
                            string line = rawLine.Trim();
                            if (line.StartsWith("#")) continue;
                            if (line.StartsWith("GEMINI_API_KEY="))
                            {
                                string val = line.Substring("GEMINI_API_KEY=".Length).Trim().Trim('"', '\'');
                                if (!string.IsNullOrEmpty(val) && val != "MY_GEMINI_API_KEY")
                                {
                                    return val;
                                }
                            }
                        }
                    }
                    else
                    {
                        string val = content.Trim('"', '\'');
                        if (!string.IsNullOrEmpty(val)) return val;
                    }
                }
                catch
                {
                }
            }

            return "";
        }

        private static string NormalizeSpanishWord(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string s = raw.Trim().ToUpperInvariant();
            s = Regex.Replace(s, "[ÁÀÄÂ]", "A");
            s = Regex.Replace(s, "[ÉÈËÊ]", "E");
            s = Regex.Replace(s, "[ÍÌÏÎ]", "I");
            s = Regex.Replace(s, "[ÓÒÖÔ]", "O");
            s = Regex.Replace(s, "[ÚÙÜÛ]", "U");
            return s;
        }

        private static bool CanFormFromRack(string word, List<string> rack)
        {
            Dictionary<string, int> pool = new Dictionary<string, int>();
            for (int i = 0; i < rack.Count; i++)
            {
                string norm = NormalizeSpanishWord(rack[i]);
                int count;
                pool.TryGetValue(norm, out count);
                pool[norm] = count + 1;
            }
            for (int i = 0; i < word.Length; i++)
            {
                string ch = word[i].ToString();
                int rem;
                if (!pool.TryGetValue(ch, out rem) || rem <= 0) return false;
                pool[ch] = rem - 1;
            }
            return true;
        }

        private static List<Dictionary<string, object>> SanitizeRackSuggestions(object rawList, List<string> rack)
        {
            List<Dictionary<string, object>> outList = new List<Dictionary<string, object>>();
            IEnumerable enumerable = rawList as IEnumerable;
            if (enumerable == null || rack.Count == 0) return outList;

            HashSet<string> seen = new HashSet<string>();
            foreach (object item in enumerable)
            {
                Dictionary<string, object> rec = item as Dictionary<string, object>;
                if (rec == null || !rec.ContainsKey("word")) continue;
                string wordRaw = rec["word"] as string;
                if (string.IsNullOrEmpty(wordRaw)) continue;

                string norm = Regex.Replace(NormalizeSpanishWord(wordRaw), "[^A-ZÑ]", "");
                if (norm.Length < 2 || norm.Length > rack.Count || seen.Contains(norm) || !CanFormFromRack(norm, rack))
                {
                    continue;
                }
                seen.Add(norm);

                string detail = "palabra española verificada";
                if (rec.ContainsKey("detail") && rec["detail"] is string)
                {
                    string d = ((string)rec["detail"]).Trim();
                    if (!string.IsNullOrEmpty(d)) detail = d;
                }

                Dictionary<string, object> match = new Dictionary<string, object>();
                match["word"] = norm;
                match["length"] = norm.Length;
                match["detail"] = detail;
                match["category"] = "base";
                outList.Add(match);
            }

            outList.Sort(delegate(Dictionary<string, object> a, Dictionary<string, object> b)
            {
                int lenA = Convert.ToInt32(a["length"]);
                int lenB = Convert.ToInt32(b["length"]);
                if (lenB != lenA) return lenB.CompareTo(lenA);
                return string.Compare((string)a["word"], (string)b["word"], StringComparison.Ordinal);
            });

            return outList;
        }

        private static Dictionary<string, object> PickCpuFromSuggestions(List<Dictionary<string, object>> matches, string difficulty)
        {
            if (string.IsNullOrEmpty(difficulty)) return null;
            if (matches.Count == 0)
            {
                Dictionary<string, object> empty = new Dictionary<string, object>();
                empty["word"] = "-";
                empty["points"] = 0;
                empty["detail"] = "Sin palabra válida";
                return empty;
            }

            Random rng = new Random();
            Dictionary<string, object> chosen = matches[0];

            if (difficulty == "concursante")
            {
                int bestLen = Convert.ToInt32(matches[0]["length"]);
                int targetLen = Math.Max(4, bestLen - (rng.NextDouble() < 0.6 ? 1 : 2));
                List<Dictionary<string, object>> pool = new List<Dictionary<string, object>>();
                foreach (Dictionary<string, object> m in matches)
                {
                    int l = Convert.ToInt32(m["length"]);
                    if (l >= targetLen - 1 && l <= targetLen + 1) pool.Add(m);
                }
                if (pool.Count > 0) chosen = pool[rng.Next(pool.Count)];
                else chosen = matches[Math.Min(matches.Count - 1, 2)];
            }
            else if (difficulty == "aprendiz")
            {
                List<Dictionary<string, object>> mid = new List<Dictionary<string, object>>();
                foreach (Dictionary<string, object> m in matches)
                {
                    int l = Convert.ToInt32(m["length"]);
                    if (l >= 3 && l <= 6) mid.Add(m);
                }
                if (mid.Count > 0) chosen = mid[rng.Next(mid.Count)];
                else chosen = matches[matches.Count - 1];
            }

            Dictionary<string, object> play = new Dictionary<string, object>();
            play["word"] = chosen["word"];
            play["points"] = chosen["length"];
            play["detail"] = chosen["detail"];
            return play;
        }

        private static readonly string[] GeminiModels = new string[] { "gemini-4-hydrogen", "gemini-3.1-flash-lite" };
        private static int _activeModelIndex = 0;
        private static DateTime _fallbackCooldownUntil = DateTime.MinValue;
        private static readonly object _modelLock = new object();

        private static List<string> GetPreferredModelOrder()
        {
            List<string> order = new List<string>();
            lock (_modelLock)
            {
                if (_activeModelIndex != 0 && DateTime.UtcNow >= _fallbackCooldownUntil)
                {
                    _activeModelIndex = 0;
                }
                order.Add(GeminiModels[_activeModelIndex]);
                for (int i = 0; i < GeminiModels.Length; i++)
                {
                    if (i != _activeModelIndex) order.Add(GeminiModels[i]);
                }
            }
            return order;
        }

        private static void PromoteFallbackModel(string nextModel)
        {
            lock (_modelLock)
            {
                for (int i = 0; i < GeminiModels.Length; i++)
                {
                    if (GeminiModels[i] == nextModel)
                    {
                        _activeModelIndex = i;
                        _fallbackCooldownUntil = DateTime.UtcNow.AddMinutes(5);
                        break;
                    }
                }
            }
        }

        private static bool IsTokenLimitError(int statusCode, string message)
        {
            if (statusCode == 429) return true;
            if (string.IsNullOrEmpty(message)) return false;
            return Regex.IsMatch(
                message,
                "token|max_tokens|resource_exhausted|quota|rate.?limit|limit|exceeded|too.?large|context|tpm|tpd|rpm|429",
                RegexOptions.IgnoreCase
            );
        }

        private static Dictionary<string, object> CallGeminiJson(string apiKey, string systemText, string userText, object responseSchema)
        {
            JavaScriptSerializer js = new JavaScriptSerializer();
            js.MaxJsonLength = 4 * 1024 * 1024;

            List<string> modelOrder = GetPreferredModelOrder();
            Exception lastErr = null;

            for (int m = 0; m < modelOrder.Count; m++)
            {
                string model = modelOrder[m];
                string thinkingLevel = (model == "gemini-3.1-flash-lite") ? "MINIMAL" : "LOW";

                Dictionary<string, object> sysPart = new Dictionary<string, object>();
                sysPart["text"] = systemText;
                Dictionary<string, object> sysInstr = new Dictionary<string, object>();
                sysInstr["parts"] = new object[] { sysPart };

                Dictionary<string, object> userPart = new Dictionary<string, object>();
                userPart["text"] = userText;
                Dictionary<string, object> contentObj = new Dictionary<string, object>();
                contentObj["role"] = "user";
                contentObj["parts"] = new object[] { userPart };

                Dictionary<string, object> thinkingCfg = new Dictionary<string, object>();
                thinkingCfg["thinkingLevel"] = thinkingLevel;

                Dictionary<string, object> genCfg = new Dictionary<string, object>();
                genCfg["responseMimeType"] = "application/json";
                genCfg["responseSchema"] = responseSchema;
                genCfg["thinkingConfig"] = thinkingCfg;

                Dictionary<string, object> reqBody = new Dictionary<string, object>();
                reqBody["systemInstruction"] = sysInstr;
                reqBody["contents"] = new object[] { contentObj };
                reqBody["generationConfig"] = genCfg;

                string bodyJson = js.Serialize(reqBody);
                byte[] bodyBytes = Encoding.UTF8.GetBytes(bodyJson);

                string endpoint = string.Format("https://generativelanguage.googleapis.com/v1beta/models/{0}:generateContent", model);
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(endpoint);
                req.Method = "POST";
                req.ContentType = "application/json; charset=utf-8";
                req.UserAgent = "aistudio-build";
                req.Headers.Add("x-goog-api-key", apiKey);
                req.Timeout = 25000;
                req.ContentLength = bodyBytes.Length;

                string respText = "";
                try
                {
                    using (Stream reqStream = req.GetRequestStream())
                    {
                        reqStream.Write(bodyBytes, 0, bodyBytes.Length);
                    }
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        respText = sr.ReadToEnd();
                    }
                }
                catch (WebException wex)
                {
                    int statusCode = 0;
                    string errBody = "";
                    if (wex.Response != null)
                    {
                        HttpWebResponse errResp = wex.Response as HttpWebResponse;
                        if (errResp != null) statusCode = (int)errResp.StatusCode;
                        try
                        {
                            using (Stream es = wex.Response.GetResponseStream())
                            using (StreamReader esr = new StreamReader(es, Encoding.UTF8))
                            {
                                errBody = esr.ReadToEnd();
                            }
                        }
                        catch { }
                    }
                    string detail = string.IsNullOrEmpty(errBody) ? wex.Message : errBody;
                    lastErr = new Exception(string.Format("Gemini HTTP {0}: {1}", statusCode, detail));
                    if (m + 1 < modelOrder.Count && IsTokenLimitError(statusCode, detail))
                    {
                        PromoteFallbackModel(modelOrder[m + 1]);
                        continue;
                    }
                    throw lastErr;
                }

                Dictionary<string, object> root = js.Deserialize<Dictionary<string, object>>(respText);
                ArrayList candidates = root != null && root.ContainsKey("candidates") ? root["candidates"] as ArrayList : null;
                if (candidates == null || candidates.Count == 0)
                {
                    throw new Exception("Gemini devolvió una respuesta vacía.");
                }
                Dictionary<string, object> first = candidates[0] as Dictionary<string, object>;
                string finishReason = first != null && first.ContainsKey("finishReason") ? first["finishReason"] as string : null;
                Dictionary<string, object> content = first != null && first.ContainsKey("content") ? first["content"] as Dictionary<string, object> : null;
                ArrayList parts = content != null && content.ContainsKey("parts") ? content["parts"] as ArrayList : null;

                StringBuilder sb = new StringBuilder();
                if (parts != null)
                {
                    foreach (object pObj in parts)
                    {
                        Dictionary<string, object> p = pObj as Dictionary<string, object>;
                        if (p != null && p.ContainsKey("text") && p["text"] is string)
                        {
                            sb.Append((string)p["text"]);
                        }
                    }
                }

                if (finishReason == "MAX_TOKENS")
                {
                    lastErr = new Exception("TOKEN_LIMIT_EXCEEDED: MAX_TOKENS");
                    if (m + 1 < modelOrder.Count)
                    {
                        PromoteFallbackModel(modelOrder[m + 1]);
                        continue;
                    }
                    throw lastErr;
                }

                string rawJson = sb.ToString().Trim();
                if (string.IsNullOrEmpty(rawJson))
                {
                    throw new Exception("Gemini devolvió contenido vacío.");
                }

                try
                {
                    return js.Deserialize<Dictionary<string, object>>(rawJson);
                }
                catch (Exception parseEx)
                {
                    lastErr = parseEx;
                    if (m + 1 < modelOrder.Count)
                    {
                        PromoteFallbackModel(modelOrder[m + 1]);
                        continue;
                    }
                    throw;
                }
            }

            if (lastErr != null) throw lastErr;
            throw new Exception("Error al consultar Gemini.");
        }

        private static object BuildVerifySchema(bool includeSuggestions)
        {
            Dictionary<string, object> strType = new Dictionary<string, object>();
            strType["type"] = "STRING";
            Dictionary<string, object> boolType = new Dictionary<string, object>();
            boolType["type"] = "BOOLEAN";

            Dictionary<string, object> props = new Dictionary<string, object>();
            props["valid"] = boolType;
            props["reason"] = strType;

            List<string> reqFields = new List<string>(new string[] { "valid", "reason" });

            if (includeSuggestions)
            {
                Dictionary<string, object> itemProps = new Dictionary<string, object>();
                itemProps["word"] = strType;
                itemProps["detail"] = strType;

                Dictionary<string, object> itemSchema = new Dictionary<string, object>();
                itemSchema["type"] = "OBJECT";
                itemSchema["properties"] = itemProps;
                itemSchema["required"] = new string[] { "word", "detail" };

                Dictionary<string, object> arrSchema = new Dictionary<string, object>();
                arrSchema["type"] = "ARRAY";
                arrSchema["items"] = itemSchema;

                props["suggestions"] = arrSchema;
                reqFields.Add("suggestions");
            }

            Dictionary<string, object> schema = new Dictionary<string, object>();
            schema["type"] = "OBJECT";
            schema["properties"] = props;
            schema["required"] = reqFields.ToArray();
            return schema;
        }

        private static object BuildSolveRackSchema()
        {
            Dictionary<string, object> strType = new Dictionary<string, object>();
            strType["type"] = "STRING";

            Dictionary<string, object> itemProps = new Dictionary<string, object>();
            itemProps["word"] = strType;
            itemProps["detail"] = strType;

            Dictionary<string, object> itemSchema = new Dictionary<string, object>();
            itemSchema["type"] = "OBJECT";
            itemSchema["properties"] = itemProps;
            itemSchema["required"] = new string[] { "word", "detail" };

            Dictionary<string, object> arrSchema = new Dictionary<string, object>();
            arrSchema["type"] = "ARRAY";
            arrSchema["items"] = itemSchema;

            Dictionary<string, object> props = new Dictionary<string, object>();
            props["suggestions"] = arrSchema;

            Dictionary<string, object> schema = new Dictionary<string, object>();
            schema["type"] = "OBJECT";
            schema["properties"] = props;
            schema["required"] = new string[] { "suggestions" };
            return schema;
        }

        private static List<string> ExtractRack(Dictionary<string, object> body)
        {
            List<string> rack = new List<string>();
            if (body == null || !body.ContainsKey("rackLetters")) return rack;
            IEnumerable raw = body["rackLetters"] as IEnumerable;
            if (raw == null) return rack;
            foreach (object item in raw)
            {
                string s = item as string;
                if (string.IsNullOrEmpty(s)) continue;
                string norm = NormalizeSpanishWord(s);
                if (Regex.IsMatch(norm, "^[A-ZÑ]$"))
                {
                    rack.Add(norm);
                }
            }
            return rack;
        }

        private static bool HandleApiRequest(HttpListenerContext ctx, string path)
        {
            if (!path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase))
            {
                return false;
            }

            try
            {
                if (path.Equals("/api/health", StringComparison.OrdinalIgnoreCase))
                {
                    string key = ResolveGeminiApiKey();
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["ok"] = true;
                    res["app"] = "Cifras y Letras TV";
                    res["runtime"] = "windows-desktop";
                    res["geminiConfigured"] = !string.IsNullOrEmpty(key);
                    res["timestamp"] = DateTime.UtcNow.ToString("o");
                    SendJson(ctx, 200, res);
                    return true;
                }

                if (path.Equals("/api/daily-challenge", StringComparison.OrdinalIgnoreCase))
                {
                    string dateKey = DateTime.UtcNow.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                    Dictionary<string, object> res = new Dictionary<string, object>();
                    res["ok"] = true;
                    res["dateKey"] = dateKey;
                    res["cifrasSeed"] = "cifras_" + dateKey;
                    res["letrasSeed"] = "letras_" + dateKey;
                    SendJson(ctx, 200, res);
                    return true;
                }

                JavaScriptSerializer js = new JavaScriptSerializer();
                string rawBody = ReadBodyString(ctx.Request);
                Dictionary<string, object> body = string.IsNullOrEmpty(rawBody)
                    ? new Dictionary<string, object>()
                    : js.Deserialize<Dictionary<string, object>>(rawBody);

                if (path.Equals("/api/verify-word", StringComparison.OrdinalIgnoreCase) && ctx.Request.HttpMethod == "POST")
                {
                    if (body == null || !body.ContainsKey("word") || !(body["word"] is string))
                    {
                        Dictionary<string, object> err = new Dictionary<string, object>();
                        err["error"] = "Debes enviar una palabra de texto.";
                        SendJson(ctx, 400, err);
                        return true;
                    }

                    List<string> rack = ExtractRack(body);
                    bool includeSuggestions = body.ContainsKey("includeSuggestions") && body["includeSuggestions"] is bool && (bool)body["includeSuggestions"] && rack.Count >= 2;
                    string cpuDiff = body.ContainsKey("cpuDifficulty") ? body["cpuDifficulty"] as string : null;
                    if (cpuDiff != "aprendiz" && cpuDiff != "concursante" && cpuDiff != "maestro") cpuDiff = null;

                    string normalized = NormalizeSpanishWord((string)body["word"]);
                    if (normalized.Length < 2 || normalized.Length > 20 || !Regex.IsMatch(normalized, "^[A-ZÑ]+$"))
                    {
                        Dictionary<string, object> invalid = new Dictionary<string, object>();
                        invalid["ok"] = true;
                        invalid["word"] = normalized;
                        invalid["valid"] = false;
                        invalid["reason"] = "La palabra debe contener al menos 2 letras españolas válidas.";
                        SendJson(ctx, 200, invalid);
                        return true;
                    }

                    if (rack.Count > 0 && !CanFormFromRack(normalized, rack))
                    {
                        Dictionary<string, object> badRack = new Dictionary<string, object>();
                        badRack["ok"] = true;
                        badRack["word"] = normalized;
                        badRack["valid"] = false;
                        badRack["reason"] = "La palabra usa letras que no estaban disponibles en el atril.";
                        SendJson(ctx, 200, badRack);
                        return true;
                    }

                    string apiKey = ResolveGeminiApiKey();
                    if (string.IsNullOrEmpty(apiKey))
                    {
                        Dictionary<string, object> noKey = new Dictionary<string, object>();
                        noKey["error"] = "Falta GEMINI_API_KEY. Configúrala en el entorno o guarda la clave en %LocalAppData%\\CifrasYLetrasTV\\gemini.key.";
                        SendJson(ctx, 503, noKey);
                        return true;
                    }

                    string rackStr = string.Join(", ", rack.ToArray());
                    string prompt = includeSuggestions
                        ? string.Format("1) Verifica si la palabra española \"{0}\" es válida según las reglas oficiales del concurso Cifras y Letras (España / RAE).\n2) Además, a partir únicamente de estas {1} fichas disponibles [{2}] (cada ficha puede usarse como máximo una vez), sugiere hasta 12 palabras españolas válidas reales.", normalized, rack.Count, rackStr)
                        : string.Format("Verifica si la palabra española \"{0}\" es válida según las reglas oficiales del concurso Cifras y Letras (España / RAE).", normalized);

                    Dictionary<string, object> parsed = CallGeminiJson(
                        apiKey,
                        "Eres el juez lingüístico oficial de Cifras y Letras España. Responde únicamente en JSON validando si la palabra existe en el español estándar (DRAE/RAE). Tu explicación (\"reason\") debe ir en español natural y ser breve (máximo 14 palabras).",
                        prompt,
                        BuildVerifySchema(includeSuggestions)
                    );

                    bool valid = parsed.ContainsKey("valid") && parsed["valid"] is bool && (bool)parsed["valid"];
                    string reason = parsed.ContainsKey("reason") && parsed["reason"] is string && !string.IsNullOrEmpty(((string)parsed["reason"]).Trim())
                        ? ((string)parsed["reason"]).Trim()
                        : (valid ? "Palabra válida reconocida." : "Palabra no válida según las reglas del concurso.");

                    List<Dictionary<string, object>> bestWords = includeSuggestions && parsed.ContainsKey("suggestions")
                        ? SanitizeRackSuggestions(parsed["suggestions"], rack)
                        : null;

                    Dictionary<string, object> okRes = new Dictionary<string, object>();
                    okRes["ok"] = true;
                    okRes["word"] = normalized;
                    okRes["valid"] = valid;
                    okRes["reason"] = reason;
                    if (bestWords != null)
                    {
                        okRes["bestWords"] = bestWords;
                        Dictionary<string, object> cpuPlay = PickCpuFromSuggestions(bestWords, cpuDiff);
                        if (cpuPlay != null) okRes["cpuPlay"] = cpuPlay;
                    }

                    SendJson(ctx, 200, okRes);
                    return true;
                }

                if (path.Equals("/api/solve-rack", StringComparison.OrdinalIgnoreCase) && ctx.Request.HttpMethod == "POST")
                {
                    List<string> rack = ExtractRack(body);
                    if (rack.Count < 2 || rack.Count > 10)
                    {
                        Dictionary<string, object> bad = new Dictionary<string, object>();
                        bad["error"] = "Debes enviar un atril de entre 2 y 10 letras válidas.";
                        SendJson(ctx, 400, bad);
                        return true;
                    }

                    string cpuDiff = body != null && body.ContainsKey("cpuDifficulty") ? body["cpuDifficulty"] as string : null;
                    if (cpuDiff != "aprendiz" && cpuDiff != "concursante" && cpuDiff != "maestro") cpuDiff = null;

                    string apiKey = ResolveGeminiApiKey();
                    if (string.IsNullOrEmpty(apiKey))
                    {
                        Dictionary<string, object> noKey = new Dictionary<string, object>();
                        noKey["error"] = "Falta GEMINI_API_KEY. Configúrala en el entorno o guarda la clave en %LocalAppData%\\CifrasYLetrasTV\\gemini.key.";
                        SendJson(ctx, 503, noKey);
                        return true;
                    }

                    string rackStr = string.Join(", ", rack.ToArray());
                    Dictionary<string, object> parsed = CallGeminiJson(
                        apiKey,
                        "Eres el juez experto de Cifras y Letras España. Devuelve únicamente un JSON con palabras españolas reales del diccionario oficial formables estrictamente con las letras del atril.",
                        string.Format("Dado este atril de {0} fichas: [{1}], encuentra hasta 16 palabras españolas reales y válidas en la RAE.", rack.Count, rackStr),
                        BuildSolveRackSchema()
                    );

                    List<Dictionary<string, object>> bestWords = parsed.ContainsKey("suggestions")
                        ? SanitizeRackSuggestions(parsed["suggestions"], rack)
                        : new List<Dictionary<string, object>>();

                    Dictionary<string, object> okRes = new Dictionary<string, object>();
                    okRes["ok"] = true;
                    okRes["bestWords"] = bestWords;
                    Dictionary<string, object> cpuPlay = PickCpuFromSuggestions(bestWords, cpuDiff);
                    if (cpuPlay != null) okRes["cpuPlay"] = cpuPlay;

                    SendJson(ctx, 200, okRes);
                    return true;
                }
            }
            catch (Exception ex)
            {
                Dictionary<string, object> errRes = new Dictionary<string, object>();
                errRes["error"] = "Error en el servidor local: " + ex.Message;
                try { SendJson(ctx, 502, errRes); } catch { }
                return true;
            }

            Dictionary<string, object> notFound = new Dictionary<string, object>();
            notFound["error"] = "Ruta API no encontrada.";
            SendJson(ctx, 404, notFound);
            return true;
        }

        private static void HandleRequest(HttpListenerContext ctx)
        {
            try
            {
                string path = "/";
                if (ctx.Request != null && ctx.Request.Url != null)
                {
                    path = ctx.Request.Url.AbsolutePath;
                }

                if (HandleApiRequest(ctx, path))
                {
                    return;
                }

                string rel = Uri.UnescapeDataString(path).TrimStart('/');
                if (string.IsNullOrEmpty(rel)) rel = "index.html";

                byte[] payload;
                if (!Assets.TryGetValue(rel, out payload))
                {
                    rel = "index.html";
                    if (!Assets.TryGetValue(rel, out payload))
                    {
                        ctx.Response.StatusCode = 404;
                        ctx.Response.Close();
                        return;
                    }
                }

                string ext = Path.GetExtension(rel);
                string mime;
                if (!MimeTypes.TryGetValue(ext, out mime))
                {
                    mime = "application/octet-stream";
                }

                ctx.Response.ContentType = mime;
                ctx.Response.Headers["Accept-Ranges"] = "bytes";
                ctx.Response.Headers["Cache-Control"] = (ext == ".mp4" || ext == ".mp3") ? "public, max-age=3600" : "no-cache";

                string rangeHeader = ctx.Request.Headers["Range"];
                if (!string.IsNullOrEmpty(rangeHeader) && rangeHeader.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase) && payload.Length > 0)
                {
                    string spec = rangeHeader.Substring("bytes=".Length).Split(',')[0].Trim();
                    string[] parts = spec.Split('-');
                    long start = 0;
                    long end = payload.Length - 1;
                    bool validRange = false;

                    if (parts.Length == 2)
                    {
                        if (string.IsNullOrEmpty(parts[0]))
                        {
                            long suffix;
                            if (long.TryParse(parts[1], out suffix) && suffix > 0)
                            {
                                start = Math.Max(0, payload.Length - suffix);
                                validRange = true;
                            }
                        }
                        else if (long.TryParse(parts[0], out start))
                        {
                            if (!string.IsNullOrEmpty(parts[1]))
                            {
                                long parsedEnd;
                                if (long.TryParse(parts[1], out parsedEnd))
                                {
                                    end = Math.Min(payload.Length - 1, parsedEnd);
                                }
                            }
                            if (start >= 0 && start <= end && start < payload.Length)
                            {
                                validRange = true;
                            }
                        }
                    }

                    if (validRange)
                    {
                        int count = (int)(end - start + 1);
                        ctx.Response.StatusCode = 206;
                        ctx.Response.Headers["Content-Range"] = string.Format("bytes {0}-{1}/{2}", start, end, payload.Length);
                        ctx.Response.ContentLength64 = count;
                        ctx.Response.OutputStream.Write(payload, (int)start, count);
                        ctx.Response.OutputStream.Close();
                        return;
                    }
                }

                ctx.Response.StatusCode = 200;
                ctx.Response.ContentLength64 = payload.Length;
                ctx.Response.OutputStream.Write(payload, 0, payload.Length);
                ctx.Response.OutputStream.Close();
            }
            catch
            {
                try { ctx.Response.Abort(); } catch { }
            }
        }

        private static string FindChromiumBrowser()
        {
            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

            string[] candidates = new string[]
            {
                Path.Combine(pf86, "Microsoft\\Edge\\Application\\msedge.exe"),
                Path.Combine(pf, "Microsoft\\Edge\\Application\\msedge.exe"),
                Path.Combine(local, "Microsoft\\Edge\\Application\\msedge.exe"),
                Path.Combine(pf, "Google\\Chrome\\Application\\chrome.exe"),
                Path.Combine(pf86, "Google\\Chrome\\Application\\chrome.exe"),
                Path.Combine(local, "Google\\Chrome\\Application\\chrome.exe"),
                Path.Combine(pf, "BraveSoftware\\Brave-Browser\\Application\\brave.exe"),
                Path.Combine(local, "BraveSoftware\\Brave-Browser\\Application\\brave.exe")
            };

            foreach (string path in candidates)
            {
                if (!string.IsNullOrEmpty(path) && File.Exists(path))
                {
                    return path;
                }
            }
            return null;
        }

        private static bool LaunchBrowserApp(string url, string appDataDir, bool waitForClose)
        {
            string browser = FindChromiumBrowser();
            if (!string.IsNullOrEmpty(browser))
            {
                string profileDir = Path.Combine(appDataDir, "BrowserProfile");
                try { Directory.CreateDirectory(profileDir); } catch { }

                string args = string.Format(
                    "--app=\"{0}\" --user-data-dir=\"{1}\" --autoplay-policy=no-user-gesture-required --no-first-run --no-default-browser-check --window-size=1280,860",
                    url,
                    profileDir
                );

                ProcessStartInfo psi = new ProcessStartInfo(browser, args);
                psi.UseShellExecute = false;
                Process proc = Process.Start(psi);
                if (proc != null)
                {
                    if (waitForClose)
                    {
                        proc.WaitForExit();
                    }
                    return true;
                }
            }

            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            return false;
        }

        private static void RunControlForm(string url)
        {
            Form form = new Form();
            form.Text = "Cifras y Letras TV";
            form.Width = 420;
            form.Height = 225;
            form.StartPosition = FormStartPosition.CenterScreen;
            form.FormBorderStyle = FormBorderStyle.FixedDialog;
            form.MaximizeBox = false;
            form.BackColor = Color.FromArgb(7, 13, 25);
            form.ForeColor = Color.White;

            Label label = new Label();
            bool hasKey = !string.IsNullOrEmpty(ResolveGeminiApiKey());
            label.Text = "Cifras y Letras TV activo en:\n" + url + "\n\n" +
                (hasKey
                    ? "Tribunal Gemini: Clave detectada correctamente."
                    : "Tribunal Gemini: Guarda tu clave en %LocalAppData%\\CifrasYLetrasTV\\gemini.key");
            label.AutoSize = false;
            label.Width = 376;
            label.Height = 82;
            label.Left = 18;
            label.Top = 16;
            label.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);

            Button openBtn = new Button();
            openBtn.Text = "Abrir juego";
            openBtn.Width = 118;
            openBtn.Height = 36;
            openBtn.Left = 18;
            openBtn.Top = 118;
            openBtn.BackColor = Color.FromArgb(6, 182, 212);
            openBtn.ForeColor = Color.FromArgb(15, 23, 42);
            openBtn.FlatStyle = FlatStyle.Flat;
            openBtn.Click += delegate
            {
                LaunchBrowserApp(url, _appDataDir, false);
            };

            Button folderBtn = new Button();
            folderBtn.Text = "Carpeta datos";
            folderBtn.Width = 118;
            folderBtn.Height = 36;
            folderBtn.Left = 144;
            folderBtn.Top = 118;
            folderBtn.BackColor = Color.FromArgb(30, 41, 59);
            folderBtn.ForeColor = Color.White;
            folderBtn.FlatStyle = FlatStyle.Flat;
            folderBtn.Click += delegate
            {
                try
                {
                    Directory.CreateDirectory(_appDataDir);
                    Process.Start("explorer.exe", _appDataDir);
                }
                catch
                {
                }
            };

            Button exitBtn = new Button();
            exitBtn.Text = "Cerrar servidor";
            exitBtn.Width = 118;
            exitBtn.Height = 36;
            exitBtn.Left = 270;
            exitBtn.Top = 118;
            exitBtn.BackColor = Color.FromArgb(127, 29, 29);
            exitBtn.ForeColor = Color.White;
            exitBtn.FlatStyle = FlatStyle.Flat;
            exitBtn.Click += delegate { form.Close(); };

            form.Controls.Add(label);
            form.Controls.Add(openBtn);
            form.Controls.Add(folderBtn);
            form.Controls.Add(exitBtn);

            Application.Run(form);
        }
    }
}
