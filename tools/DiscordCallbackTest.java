package studio.drift.remix;

import java.net.*;
import java.io.*;
import java.util.UUID;
import static java.nio.charset.StandardCharsets.UTF_8;

// No Discord access, app credentials or real authorization data.
public class DiscordCallbackTest {
    private static final String PKG="studio.drift.remix.qa";
    private static String request(DiscordCallback listener,String uri)throws Exception{
        try(Socket peer=new Socket("127.0.0.1",listener.port())){
            peer.setSoTimeout(6000);
            String header="GET "+uri+" HTTP/1.1\r\nHost: 127.0.0.1:"+listener.port()+"\r\nConnection: close\r\n\r\n";
            peer.getOutputStream().write(header.getBytes(UTF_8));
            return new String(peer.getInputStream().readAllBytes(),UTF_8);
        }
    }
    private static void check(boolean condition){if(!condition)throw new AssertionError("Unexpected callback behavior");}
    static void failed(DiscordCallback listener,String reason)throws Exception{
        try{listener.await(150);throw new AssertionError("Unexpected success");}
        catch(IOException e){check(e.getMessage().contains(reason));}
    }
    public static void main(String[] args)throws Exception{
        String state=UUID.randomUUID().toString(),code=UUID.randomUUID().toString();
        int port;
        try(DiscordCallback listener=new DiscordCallback(0,state,PKG);
            Socket idle=new Socket("127.0.0.1",listener.port())){
            port=listener.port();
            check(request(listener,"/favicon.ico").isEmpty());
            check(request(listener,"/callback?code="+code+"&state=other").isEmpty());
            check(request(listener,"/callback?state="+state+"&state=x&code=invalid").isEmpty());
            String response=request(listener,"/callback?code="+code+"&state="+state);
            check(listener.await(2000).equals(code));
            check(response.startsWith("HTTP/1.1 200")&&response.contains("Cache-Control: no-store"));
            check(response.contains(PKG+"://signin/return")&&!response.contains(code)&&!response.contains(state));
        }
        try(DiscordCallback listener=new DiscordCallback(port,state,PKG)){
            request(listener,"/callback?error=access_denied&state="+state);
            failed(listener,"canceled");
        }
        try(DiscordCallback listener=new DiscordCallback(port,state,PKG)){failed(listener,"timed out");}
        try(DiscordCallback listener=new DiscordCallback(port,state,PKG)){
            listener.close();failed(listener,"canceled");
        }
        try(DiscordCallback listener=new DiscordCallback(port,state,PKG)){
            listener.browserFailed();failed(listener,"browser");
        }
        System.out.println("Discord Android callback passed: idle browser connection, state, denial, timeout, retry, cancellation, private return link.");
    }
}
