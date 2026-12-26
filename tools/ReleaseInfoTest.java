package studio.drift.remix;
import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.util.Locale;

public class ReleaseInfoTest {
    public static void main(String[] args) throws Exception {
        String modulus=new String(Files.readAllBytes(Paths.get("update-public.txt")),"US-ASCII");
        byte[] record=Files.readAllBytes(Paths.get(args[0]));
        ReleaseInfo r=new ReleaseInfo(record,modulus);
        if(!r.newer(200) || r.newer(r.code) || r.newer(r.code+1))throw new AssertionError();
        record[9]^=1;
        try{new ReleaseInfo(record,modulus);throw new AssertionError();}catch(SignatureException good){}
        File apk=new File(args[1]);
        if(apk.length()!=r.size)throw new AssertionError();
        MessageDigest sha=MessageDigest.getInstance("SHA-256");
        try(InputStream in=new DigestInputStream(new FileInputStream(apk),sha)){
            byte[] b=new byte[65536];
            while(in.read(b)!=-1){}
        }
        if(!String.format(Locale.ROOT,"%064x",new java.math.BigInteger(1,sha.digest())).equals(r.hash))throw new AssertionError();
        System.out.println("Android signed record, tamper rejection, version ordering and APK digest passed");
        if(args.length>2){
            ReleaseInfo live=ReleaseInfo.latest(modulus);
            if(!live.version.equals(r.version)||live.code!=r.code||!live.hash.equals(r.hash))throw new AssertionError();
            File copy=File.createTempFile("Drift-",".apk");
            try{live.download(copy);}finally{copy.delete();}
            System.out.println("Android client verified live GitHub metadata and APK download");
        }
    }
}
