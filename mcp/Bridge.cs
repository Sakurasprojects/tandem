using System;
using System.IO;
using System.IO.Pipes;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

// MCP clients launch this small stdio adapter. Tandem owns the MCP server and all editor state.
// The bridge outlives Tandem restarts: when the pipe closes it keeps the client's stdio session,
// reconnects when Tandem is back, and replays the client's initialize handshake to the new server.
// While Tandem is closed, requests get a JSON-RPC error instead of the process exiting.
internal static class TandemBridge
{
    const string ReplayId = "\"tandem-bridge-replay\"";
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
    static readonly Regex IdRx = new Regex("\"id\"\\s*:\\s*(\"(?:[^\"\\\\]|\\\\.)*\"|-?\\d+)");
    static readonly Regex MethodRx = new Regex("\"method\"\\s*:\\s*\"([^\"]+)\"");
    static readonly object outLock = new object(), pipeLock = new object();
    static string pipeName, client, key, initRequest, initializedNote;
    static StreamWriter stdout, pipeWriter;
    static StreamReader pipeReader;
    static NamedPipeClientStream pipe;

    static int Main(string[] args)
    {
        key = Environment.GetEnvironmentVariable("TANDEM_MCP_KEY");
        if (args.Length != 2 || !args[0].StartsWith("tandem-editor-") || String.IsNullOrEmpty(key))
        {
            Console.Error.WriteLine("Enable this client in Tandem Settings > MCP connections.");
            return 2;
        }
        pipeName = args[0]; client = args[1];
        stdout = new StreamWriter(Console.OpenStandardOutput(), Utf8);
        stdout.NewLine = "\n"; stdout.AutoFlush = true;
        // Give Tandem time to start if the client launches first.
        DateTime deadline = DateTime.UtcNow.AddSeconds(15);
        while (!Connect())
        {
            if (DateTime.UtcNow > deadline)
            {
                Console.Error.WriteLine("Open Tandem, enable the connection, and reopen your AI client.");
                return 1;
            }
            Thread.Sleep(500);
        }
        var reader = new Thread(PipeLoop);
        reader.IsBackground = true;
        reader.Start();
        var input = new StreamReader(Console.OpenStandardInput(), Utf8);
        string line;
        while ((line = input.ReadLine()) != null)
        {
            if (line.Length == 0) continue;
            Match m = MethodRx.Match(line);
            string method = m.Success ? m.Groups[1].Value : null;
            if (method == "initialize") initRequest = line;
            else if (method == "notifications/initialized") initializedNote = line;
            if (!Send(line))
            {
                Match id = IdRx.Match(line);
                if (method != null && id.Success)
                    WriteOut("{\"jsonrpc\":\"2.0\",\"id\":" + id.Groups[1].Value +
                        ",\"error\":{\"code\":-32000,\"message\":\"Tandem is closed or restarting. Open Tandem and try again in a moment.\"}}");
            }
        }
        return 0; // The client closed stdin.
    }

    static void WriteOut(string line)
    {
        lock (outLock) { stdout.WriteLine(line); }
    }

    static bool Send(string line)
    {
        lock (pipeLock)
        {
            if (pipeWriter == null) return false;
            try { pipeWriter.WriteLine(line); pipeWriter.Flush(); return true; }
            catch { Drop(); return false; }
        }
    }

    static void Drop()
    {
        lock (pipeLock)
        {
            pipeWriter = null; pipeReader = null;
            if (pipe != null) { try { pipe.Dispose(); } catch { } pipe = null; }
        }
    }

    // Connects and authenticates once. On a reconnect, replays initialize before anything else is sent.
    static bool Connect()
    {
        NamedPipeClientStream p = null;
        try
        {
            p = new NamedPipeClientStream(".", pipeName, PipeDirection.InOut, PipeOptions.Asynchronous, TokenImpersonationLevel.Identification);
            p.Connect(2000);
            byte[] header = Encoding.ASCII.GetBytes(client + " " + key + "\n");
            p.Write(header, 0, header.Length);
            p.Flush();
            if (p.ReadByte() != 6) { p.Dispose(); return false; }
            var writer = new StreamWriter(p, Utf8);
            writer.NewLine = "\n";
            lock (pipeLock)
            {
                if (initRequest != null)
                {
                    writer.WriteLine(IdRx.Replace(initRequest, "\"id\":" + ReplayId, 1));
                    writer.Flush();
                }
                pipe = p; pipeWriter = writer; pipeReader = new StreamReader(p, Utf8);
            }
            return true;
        }
        catch
        {
            if (p != null) { try { p.Dispose(); } catch { } }
            return false;
        }
    }

    static void PipeLoop()
    {
        while (true)
        {
            StreamReader r;
            lock (pipeLock) { r = pipeReader; }
            if (r != null)
            {
                try
                {
                    string line;
                    while ((line = r.ReadLine()) != null)
                    {
                        if (line.Contains(ReplayId))
                        {
                            // Answer to the replayed initialize: hide it from the client and finish the handshake.
                            if (initializedNote != null) Send(initializedNote);
                            continue;
                        }
                        WriteOut(line);
                    }
                }
                catch { }
                Drop();
            }
            while (!Connect()) Thread.Sleep(1000);
        }
    }
}
