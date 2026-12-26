package studio.drift.remix;

import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import static java.nio.charset.StandardCharsets.UTF_8;

// Only the loopback request carries OAuth data. The browser's return link just brings Main forward.
final class DiscordCallback implements Closeable {
    static final int PORT=43827;
    private final ServerSocket server=new ServerSocket();
    private final ExecutorService readers=Executors.newFixedThreadPool(4);
    private final Set<Socket> sockets=ConcurrentHashMap.newKeySet();
    private final CompletableFuture<String> result=new CompletableFuture<>();
    private final String expected,appId;
    DiscordCallback(int port,String state,String pkg)throws IOException{
        expected=state;appId=pkg;
        server.setReuseAddress(true);
        server.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"),port),8);
        new Thread(this::accept,"Drift login").start();
    }
    int port(){return server.getLocalPort();}
    private void accept(){
        while(!server.isClosed()&&!result.isDone()){
            try{
                Socket socket=server.accept();
                if(sockets.size()>=6||server.isClosed()){socket.close();continue;}
                sockets.add(socket);
                try{readers.execute(()->read(socket));}
                catch(RejectedExecutionException closed){sockets.remove(socket);socket.close();}
            }catch(IOException ex){
                if(!server.isClosed())result.completeExceptionally(new IOException("Discord callback interrupted. Please retry."));
                return;
            }
        }
    }
    private void read(Socket socket){
        try(Socket peer=socket){
            peer.setSoTimeout(3500);
            BufferedReader in=new BufferedReader(new InputStreamReader(peer.getInputStream(),UTF_8));
            StringBuilder head=new StringBuilder();
            int n;
            while(head.length()<16384&&(n=in.read())!=-1){
                head.append((char)n);
                int len=head.length();
                if(n=='\n'&&len>=4&&head.substring(len-4).equals("\r\n\r\n"))break;
            }
            String[] lines=head.toString().split("\r\n");
            if(lines.length<2||!head.toString().endsWith("\r\n\r\n"))return;
            String[] request=lines[0].split(" ");
            if(request.length!=3||!"GET".equals(request[0])||!request[1].startsWith("/callback?")||
                !request[2].matches("HTTP/1\\.[01]"))return;
            boolean host=false;
            for(String line:lines)if(line.regionMatches(true,0,"host:",0,5)){
                if(host||!line.substring(5).trim().equals("127.0.0.1:"+port()))return;
                host=true;
            }
            if(!host)return;
            Map<String,String> params=new HashMap<>();
            for(String part:request[1].substring("/callback?".length()).split("&")){
                String[] kv=part.split("=",2);
                if(kv.length==2&&params.put(URLDecoder.decode(kv[0],"UTF-8"),URLDecoder.decode(kv[1],"UTF-8"))!=null)return;
            }
            if(!expected.equals(params.get("state")))return;
            String code=params.get("code");
            boolean denied=params.containsKey("error");
            if(!denied&&(code==null||code.isEmpty()))return;
            if(denied&&code!=null)return;
            synchronized(result){
                if(result.isDone())return;
                try{respond(peer,denied);}
                finally{
                    if(denied)result.completeExceptionally(new IOException("Discord sign-in canceled."));
                    else result.complete(code);
                }
            }
        }catch(IOException|IllegalArgumentException ignored){
            // A browser may preconnect and send no data. It must not terminate a later valid login.
        }finally{sockets.remove(socket);}
    }
    private void respond(Socket peer,boolean denied)throws IOException{
        String link=appId+"://signin/return";
        String html="<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"+
            "<title>Drift</title><style>body{background:#101017;color:#f4f0ff;font:17px system-ui;text-align:center;padding:15vh 20px}"+
            "h1{color:#ceafff}p{color:#c7c2d6}a{display:inline-block;margin:18px;padding:15px 28px;background:#c7aaff;color:#191323;border-radius:18px;text-decoration:none;font-weight:650}</style>"+
            "<h1>Drift</h1><p>"+(denied?"Sign-in canceled.":"Approval received. Return to Drift to finish signing in.")+"</p>"+
            "<a href='"+link+"'>Return to Drift</a><p>If the button doesn’t open Drift, switch back using Recent apps.</p>";
        byte[] data=html.getBytes(UTF_8);
        OutputStream out=peer.getOutputStream();
        out.write(("HTTP/1.1 200 OK\r\nConnection: close\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\n"+
            "Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'\r\n"+
            "Content-Type: text/html; charset=utf-8\r\nContent-Length: "+data.length+"\r\n\r\n").getBytes(UTF_8));
        out.write(data);out.flush();
    }
    void browserFailed(){result.completeExceptionally(new IOException("Could not open sign-in. Set a default web browser and try again."));}
    String await(long millis)throws IOException{
        try{return result.get(millis,TimeUnit.MILLISECONDS);}
        catch(TimeoutException e){throw new IOException("Discord sign-in timed out. Please try again.");}
        catch(ExecutionException e){throw new IOException(e.getCause().getMessage());}
        catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException("Discord sign-in canceled.");}
    }
    @Override public void close(){
        result.completeExceptionally(new IOException("Discord sign-in canceled."));
        try{server.close();}catch(IOException ignored){}
        for(Socket s:sockets)try{s.close();}catch(IOException ignored){}
        readers.shutdownNow();
    }
}
