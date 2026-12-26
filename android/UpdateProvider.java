package studio.drift.remix;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

// A single read-only cache entry. No file/path from the caller is resolved.
public final class UpdateProvider extends ContentProvider {
    static final String MIME="application/vnd.android.package-archive";
    static Uri uri(Context c){return Uri.parse("content://"+c.getPackageName()+".updates/Drift.apk");}
    static File apk(Context c){return new File(c.getCacheDir(),"Drift-update.apk");}
    public boolean onCreate(){return true;}
    private void requireApk(Uri u){if(!uri(getContext()).equals(u))throw new SecurityException();}
    @Override public String getType(Uri u){requireApk(u);return MIME;}
    @Override public ParcelFileDescriptor openFile(Uri u,String mode) throws FileNotFoundException {
        requireApk(u);
        if(!"r".equals(mode))throw new SecurityException();
        return ParcelFileDescriptor.open(apk(getContext()),ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri u,String[] columns,String where,String[] args,String order){
        requireApk(u);
        if(columns==null)columns=new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE};
        MatrixCursor result=new MatrixCursor(columns);
        MatrixCursor.RowBuilder row=result.newRow();
        for(String column:columns){
            if(OpenableColumns.DISPLAY_NAME.equals(column))row.add("Drift.apk");
            else if(OpenableColumns.SIZE.equals(column))row.add(apk(getContext()).length());
            else row.add(null);
        }
        return result;
    }
    @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
    @Override public int update(Uri u,ContentValues v,String w,String[] a){throw new UnsupportedOperationException();}
    @Override public int delete(Uri u,String w,String[] a){throw new UnsupportedOperationException();}
}
