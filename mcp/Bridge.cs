using System;
using System.IO;
using System.IO.Pipes;
using System.Security.Principal;
using System.Text;
using System.Threading.Tasks;

// MCP clients launch this small stdio adapter. Tandem owns the MCP server and all editor state.
internal static class TandemBridge
{
    static int Main(string[] args)
    {
        string key = Environment.GetEnvironmentVariable("TANDEM_MCP_KEY");
        if (args.Length != 2 || !args[0].StartsWith("tandem-editor-") || String.IsNullOrEmpty(key))
        {
            Console.Error.WriteLine("Enable this client in Tandem Settings > MCP connections.");
            return 2;
        }
        try
        {
            using (var pipe = new NamedPipeClientStream(".", args[0], PipeDirection.InOut,
                    PipeOptions.Asynchronous, TokenImpersonationLevel.Identification))
            {
                pipe.Connect(4500);
                var header = Encoding.ASCII.GetBytes(args[1] + " " + key + "\n");
                pipe.Write(header, 0, header.Length);
                pipe.Flush();
                if (pipe.ReadByte() != 6)
                {
                    Console.Error.WriteLine("This Tandem connection is disabled. Reopen the AI client after enabling it.");
                    return 3;
                }
                var input = Console.OpenStandardInput();
                var output = Console.OpenStandardOutput();
                // Either endpoint can finish first, including a client terminating at stdin EOF.
                var inbound = Task.Run(() => input.CopyTo(pipe));
                var outbound = Task.Run(() => pipe.CopyTo(output));
                var completed = Task.WhenAny(inbound, outbound).GetAwaiter().GetResult();
                completed.GetAwaiter().GetResult();
            }
            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine("Open Tandem, enable the connection, and reopen your AI client. " + ex.Message);
            return 1;
        }
    }
}

