package eg.ammarwael.knit;

import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.ContentProvider;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.InputStream;

/**
 * Lightweight, zero-dependency, read-only ContentProvider serving temporary clipboard images
 * inside cacheDir/knit_clip/ so PC images copied to Android Clipboard paste directly into
 * WhatsApp, Discord, Telegram, Instagram, Gboard, Samsung Keyboard & Notes!
 */
public final class KnitClipProvider extends ContentProvider {
    public static final String AUTHORITY = "eg.ammarwael.knit.clipprovider";
    private static final String SUBDIR = "knit_clip";
    private static final int MAX_RAW_IMAGE_BYTES = 14 * 1024 * 1024;

    public static final class RichClip {
        public final String kind; // "image" | "text" | "empty"
        public final String text;
        public final String imageBase64;
        public final String mime;

        public RichClip(String kind, String text, String imageBase64, String mime) {
            this.kind = kind;
            this.text = text != null ? text : "";
            this.imageBase64 = imageBase64 != null ? imageBase64 : "";
            this.mime = mime != null ? mime : "";
        }
    }

    private static File getClipDir(Context ctx) {
        File dir = new File(ctx.getCacheDir(), SUBDIR);
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private File resolveSafeFile(Uri uri) {
        Context ctx = getContext();
        if (ctx == null || uri == null) return null;
        String seg = uri.getLastPathSegment();
        if (seg == null || seg.isEmpty() || seg.contains("/") || seg.contains("\\") || seg.contains("..") || seg.indexOf('\0') >= 0) {
            return null;
        }
        try {
            File dir = getClipDir(ctx).getCanonicalFile();
            File f = new File(dir, seg).getCanonicalFile();
            if (!f.getPath().startsWith(dir.getPath() + File.separator)) return null;
            return (f.exists() && f.isFile()) ? f : null;
        } catch (Exception ignored) {
            return null;
        }
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public String getType(Uri uri) {
        String seg = uri != null ? uri.getLastPathSegment() : "";
        if (seg != null) {
            String low = seg.toLowerCase();
            if (low.endsWith(".jpg") || low.endsWith(".jpeg")) return "image/jpeg";
            if (low.endsWith(".webp")) return "image/webp";
            if (low.endsWith(".gif")) return "image/gif";
        }
        return "image/png";
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        File f = resolveSafeFile(uri);
        if (f == null) return null;
        String[] cols = (projection != null && projection.length > 0)
                ? projection
                : new String[]{ OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
        MatrixCursor mc = new MatrixCursor(cols, 1);
        Object[] row = new Object[cols.length];
        for (int i = 0; i < cols.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) row[i] = f.getName();
            else if (OpenableColumns.SIZE.equals(cols[i])) row[i] = f.length();
            else row[i] = null;
        }
        mc.addRow(row);
        return mc;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (mode != null && !"r".equals(mode)) {
            throw new SecurityException("KnitClipProvider is strictly read-only");
        }
        File f = resolveSafeFile(uri);
        if (f == null) throw new FileNotFoundException("Clip image not found");
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) { return null; }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) { return 0; }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) { return 0; }

    public static boolean writeImageToClipboard(Context ctx, String base64, String mime) {
        if (ctx == null || base64 == null || base64.isEmpty()) return false;
        try {
            String clean = base64;
            int comma = clean.indexOf(',');
            if (clean.startsWith("data:") && comma > 0) clean = clean.substring(comma + 1);
            byte[] bytes = Base64.decode(clean, Base64.DEFAULT);
            if (bytes == null || bytes.length < 16 || bytes.length > 18 * 1024 * 1024) return false;

            File dir = getClipDir(ctx);
            File[] old = dir.listFiles();
            if (old != null) {
                for (File f : old) {
                    try { f.delete(); } catch (Exception ignored) {}
                }
            }
            String m = (mime != null ? mime.toLowerCase() : "image/png");
            String ext = m.contains("jpeg") || m.contains("jpg") ? ".jpg"
                    : (m.contains("webp") ? ".webp" : ".png");
            String fileName = "knit_clip_" + System.currentTimeMillis() + ext;
            File outFile = new File(dir, fileName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(bytes);
                fos.flush();
            }

            Uri contentUri = new Uri.Builder()
                    .scheme("content")
                    .authority(AUTHORITY)
                    .appendPath(fileName)
                    .build();
            ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null) return false;
            cm.setPrimaryClip(ClipData.newUri(ctx.getContentResolver(), "Knit Image", contentUri));
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    public static RichClip readClipboardRich(Context ctx) {
        if (ctx == null) return new RichClip("empty", "", "", "");
        try {
            ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null || !cm.hasPrimaryClip()) return new RichClip("empty", "", "", "");
            ClipData cd = cm.getPrimaryClip();
            if (cd == null || cd.getItemCount() <= 0) return new RichClip("empty", "", "", "");
            ClipDescription desc = cd.getDescription();
            ClipData.Item item = cd.getItemAt(0);
            Uri uri = item.getUri();
            if (uri != null) {
                ContentResolver cr = ctx.getContentResolver();
                String mime = cr.getType(uri);
                boolean looksLikeImage = (mime != null && mime.toLowerCase().startsWith("image/"))
                        || (desc != null && desc.hasMimeType("image/*"));
                if (looksLikeImage) {
                    byte[] raw = readUriBytesBounded(cr, uri, MAX_RAW_IMAGE_BYTES);
                    if (raw != null && raw.length > 16) {
                        String outMime = (mime != null && mime.toLowerCase().startsWith("image/")) ? mime : "image/png";
                        // Re-encode WebP or oversized >5MB images to JPEG 90% so Windows Clipboard.SetImage always succeeds fast!
                        if (outMime.contains("webp") || raw.length > 5 * 1024 * 1024) {
                            Bitmap bmp = BitmapFactory.decodeByteArray(raw, 0, raw.length);
                            if (bmp != null) {
                                try {
                                    ByteArrayOutputStream baos = new ByteArrayOutputStream(Math.min(raw.length, 512 * 1024));
                                    bmp.compress(Bitmap.CompressFormat.JPEG, 90, baos);
                                    raw = baos.toByteArray();
                                    outMime = "image/jpeg";
                                } finally {
                                    bmp.recycle();
                                }
                            }
                        }
                        if (raw.length <= MAX_RAW_IMAGE_BYTES) {
                            String b64 = Base64.encodeToString(raw, Base64.NO_WRAP);
                            return new RichClip("image", "", b64, outMime);
                        }
                    }
                }
            }
            CharSequence cs = item.coerceToText(ctx);
            if (cs != null) {
                String txt = cs.toString();
                if (!txt.isEmpty()) return new RichClip("text", txt, "", "");
            }
        } catch (Exception ignored) {}
        return new RichClip("empty", "", "", "");
    }

    private static byte[] readUriBytesBounded(ContentResolver cr, Uri uri, int maxBytes) {
        try (InputStream in = cr.openInputStream(uri)) {
            if (in == null) return null;
            ByteArrayOutputStream baos = new ByteArrayOutputStream(65536);
            byte[] buf = new byte[32768];
            int total = 0;
            int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > maxBytes) return null;
                baos.write(buf, 0, n);
            }
            return baos.toByteArray();
        } catch (Exception ignored) {
            return null;
        }
    }
}
