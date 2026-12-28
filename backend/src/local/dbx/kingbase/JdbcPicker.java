package local.dbx.kingbase;

import com.google.gson.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/** One native picker per shared sidecar. Only its owning tab can cancel it. */
final class JdbcPicker {
    private final Path helper;
    private Process active;
    private String owner;
    private boolean closed;

    JdbcPicker(Path helper) { this.helper = helper; }

    static boolean isJar(Path file) {
        return file.toString().toLowerCase(Locale.ROOT).endsWith(".jar") && Files.isRegularFile(file) && Files.isReadable(file);
    }

    static String selectedPath(String json) {
        JsonElement value = JsonParser.parseString(json).getAsJsonObject().get("path");
        if (value != null && value.isJsonNull()) return null;
        if (value == null || !value.isJsonPrimitive() || !value.getAsJsonPrimitive().isString())
            throw new IllegalArgumentException("Invalid file picker response");
        String path = value.getAsString();
        if (path.length() <= 4096 && path.indexOf('\n') < 0 && path.indexOf('\r') < 0 && path.indexOf('\0') < 0) {
            Path file = Paths.get(path);
            if (file.isAbsolute() && isJar(file)) return path;
        }
        throw new Main.Failure(-32602,"请选择可读取的本机 JDBC 驱动文件（.jar）。");
    }

    String pick(String tab) {
        Process process = null;
        try {
            synchronized (this) {
                if (closed) return null;
                if (active != null) throw new Main.Failure(-32025,"请先完成已打开的驱动文件选择。");
                if (helper == null || !Files.isExecutable(helper)) throw new IOException();
                process = new ProcessBuilder(helper.toString(),"--pick-jdbc").redirectError(ProcessBuilder.Redirect.DISCARD).start();
                active = process;
                owner = tab;
            }
            process.getOutputStream().close();
            // A long Unicode path can exceed the Windows pipe buffer before the helper exits.
            InputStream stdout = process.getInputStream();
            CompletableFuture<byte[]> result = CompletableFuture.supplyAsync(() -> {
                try { return stdout.readNBytes(32 * 1024); }
                catch (IOException e) { throw new UncheckedIOException(e); }
            });
            if (!process.waitFor(120, TimeUnit.SECONDS))
                throw new Main.Failure(-32025,"文件选择超时，请重试或手动输入驱动绝对路径。");
            synchronized (this) { if (owner == null) return null; }
            if (process.exitValue() != 0) throw new IOException();
            return selectedPath(new String(result.get(2,TimeUnit.SECONDS),StandardCharsets.UTF_8));
        } catch (Main.Failure e) { throw e; }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); return null; }
        catch (Exception e) { throw new Main.Failure(-32025,"无法打开文件选择窗口，请手动输入驱动绝对路径。"); }
        finally {
            if (process != null) synchronized (this) {
                if (process.isAlive()) process.destroyForcibly();
                active = null;
                owner = null;
            }
        }
    }

    synchronized boolean cancel(String tab) {
        if (owner == null || !owner.equals(tab)) return false;
        owner = null;
        active.destroyForcibly();
        return true;
    }

    synchronized void close() {
        closed = true;
        cancel(owner);
    }
}
