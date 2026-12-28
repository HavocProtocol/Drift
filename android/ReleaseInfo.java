package studio.drift.remix;

import java.io.*;
import java.math.BigInteger;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.RSAPublicKeySpec;
import java.util.Base64;
import javax.net.ssl.HttpsURLConnection;

// Kept independent of Android so the actual transport and verification can run on a JVM.
final class ReleaseInfo {
    static final String RELEASES="https://github.com/HavocProtocol/Drift/releases/";
    final String version,hash;
    final int code,size;

    ReleaseInfo(byte[] data,String modulus) throws Exception {
        String text=new String(data,StandardCharsets.US_ASCII);
        String[] lines=text.split("\n",-1);
        if(data.length>4096 || lines.length!=8 || !lines[0].equals("Drift-v1"))throw new IOException();
        Signature verifier=Signature.getInstance("SHA256withRSA");
        BigInteger n=new BigInteger(1,Base64.getDecoder().decode(modulus.trim()));
        verifier.initVerify(KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(n,BigInteger.valueOf(65537))));
        verifier.update(data,0,text.lastIndexOf('\n')+1);
        if(!verifier.verify(Base64.getDecoder().decode(lines[7])))throw new SignatureException();
        version=lines[1];code=Integer.parseInt(lines[2]);
        if(!version.matches("[0-9]{1,4}\\.[0-9]{1,4}\\.[0-9]{1,4}") || code<1)throw new IOException();
        for(int i=3;i<=5;i+=2){
            int length=Integer.parseInt(lines[i]);
            if(length<1 || length>256*1024*1024 || !lines[i+1].matches("[a-f0-9]{64}"))throw new IOException();
        }
        size=Integer.parseInt(lines[5]);hash=lines[6];
    }
    boolean newer(long installed){return code>installed;}

    static void fetch(String address,OutputStream output,int limit) throws Exception {
        URL url=new URL(address);
        long start=System.nanoTime();
        for(int i=0;i<6;i++){
            String host=url.getHost();
            if(!"https".equals(url.getProtocol()) || (url.getPort()!=-1 && url.getPort()!=443) ||
               url.getUserInfo()!=null || !(host.equals("github.com") || host.equals("release-assets.githubusercontent.com")
               || host.equals("objects.githubusercontent.com")))throw new IOException();
            HttpsURLConnection con=(HttpsURLConnection)url.openConnection();
            try{
                con.setInstanceFollowRedirects(false);con.setUseCaches(false);
                con.setRequestProperty("User-Agent","Drift-Android");
                con.setConnectTimeout(15000);con.setReadTimeout(15000);
                int status=con.getResponseCode();
                if(status>=300 && status<400){
                    url=new URL(url,con.getHeaderField("Location"));continue;
                }
                if(status!=200 || con.getContentLengthLong()>limit)throw new IOException();
                try(InputStream input=con.getInputStream()){
                    byte[] buf=new byte[65536];
                    int count,total=0;
                    while((count=input.read(buf))!=-1){
                        total+=count;
                        if(total>limit || Thread.currentThread().isInterrupted() ||
                          System.nanoTime()-start>900000000000L)throw new IOException();
                        output.write(buf,0,count);
                    }
                }
                return;
            }finally{con.disconnect();}
        }
        throw new IOException();
    }

    static ReleaseInfo latest(String key) throws Exception {
        ByteArrayOutputStream record=new ByteArrayOutputStream();
        fetch(RELEASES+"latest/download/Drift.update",record,4096);
        return new ReleaseInfo(record.toByteArray(),key);
    }
    void download(File file) throws Exception {
        MessageDigest sha=MessageDigest.getInstance("SHA-256");
        for(int attempt=0;;attempt++){
            try(OutputStream output=new DigestOutputStream(new FileOutputStream(file),sha)){
                fetch(RELEASES+"download/v"+version+"/Drift.apk",output,size);
                if(file.length()!=size)throw new EOFException();
                break;
            }catch(IOException ex){
                if(attempt!=0||Thread.currentThread().isInterrupted())throw ex;
                sha.reset();
                Thread.sleep(1200);
            }
        }
        if(file.length()!=size || !String.format(java.util.Locale.ROOT,"%064x",new BigInteger(1,sha.digest())).equals(hash))
            throw new SignatureException();
    }
}
