using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;
using System.Threading.Tasks;

[assembly: AssemblyTitle("Drafts Setup")]
[assembly: AssemblyProduct("Drafts")]
[assembly: AssemblyVersion("0.3.0.0")]

internal class Setup : Form {
    Label line = new Label();
    Button action = new Button();
    ProgressBar bar = new ProgressBar();
    bool running = false;
    string target;
    [STAThread] static int Main(string[] args) {
        if (args.Length == 1 && args[0]=="--verify") {
            try { Unpack(null,null); return 0; } catch { return 1; }
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Setup());
        return 0;
    }
    public Setup() {
        Text="Drafts Setup";
        BackColor=Color.White;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition=FormStartPosition.CenterScreen;
        AutoScaleMode=AutoScaleMode.Dpi;
        FormBorderStyle=FormBorderStyle.FixedDialog;
        MaximizeBox=false;
        Font=new Font("Segoe UI",10);
        ClientSize=new Size(490,260);
        Label title=new Label {Text="Drafts 0.3",Font=new Font("Segoe UI",22,FontStyle.Bold),Left=26,Top=22,Width=425,Height=53};
        line.SetBounds(30,83,430,70);
        line.Text="Close Drafts before installing. Setup adds a Drafts Workspace desktop shortcut and keeps your existing boards and PDFs.";
        action.SetBounds(315,190,145,42);
        action.Text="Install";
        action.ForeColor=Color.White;
        action.FlatStyle=FlatStyle.Flat;
        action.BackColor=Color.FromArgb(37,99,235);
        action.Click+=Install;
        bar.SetBounds(30,157,430,7);
        bar.Visible=false;
        Controls.AddRange(new Control[]{title,line,bar,action});
        AcceptButton=action;
        FormClosing+=(s,e)=>{e.Cancel=running;};
    }

    static void Unpack(string dir,Action<int> progress) {
        using(Stream input=Assembly.GetExecutingAssembly().GetManifestResourceStream("Drafts.zip"))
        using(ZipArchive zip=new ZipArchive(input,ZipArchiveMode.Read)) {
            if(zip.GetEntry("Drafts.exe")==null || zip.GetEntry("resources/app/dist/index.html")==null ||
               zip.GetEntry("resources/app/dist-electron/main.js")==null) throw new InvalidDataException("Incomplete package.");
            int i=0;
            foreach(ZipArchiveEntry part in zip.Entries) {
                if(part.Name.Length==0) continue;
                if(dir==null) {
                    using(Stream source=part.Open()) source.CopyTo(Stream.Null);
                } else {
                    string dest=Path.GetFullPath(Path.Combine(dir,part.FullName));
                    if(!dest.StartsWith(dir+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("Invalid package path.");
                    Directory.CreateDirectory(Path.GetDirectoryName(dest));
                    part.ExtractToFile(dest,false);
                    if(new FileInfo(dest).Length!=part.Length)throw new InvalidDataException("Incomplete app file.");
                }
                if(progress!=null)progress(++i*100/zip.Entries.Count);
            }
        }
    }
    async void Install(object sender,EventArgs e) {
        if(target!=null) {
            try { Process.Start(new ProcessStartInfo(Path.Combine(target,"Drafts.exe")){WorkingDirectory=target}); Close(); }
            catch(Exception ex) { line.Text=ex.Message; }
            return;
        }
        running=true; action.Enabled=false;bar.Visible=true;line.Text="Installing Drafts for this Windows account…";
        try {
            string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","Drafts Workspace 0.3");
            string folder=root;
            int num=1;
            while(Directory.Exists(folder))folder=root+" ("+(++num)+")";
            Directory.CreateDirectory(folder);
            string dest=folder;
            await Task.Run(()=>Unpack(dest,n=>BeginInvoke(new Action(()=>bar.Value=n))));
            string exe=Path.Combine(folder,"Drafts.exe");
            string desktop=Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            string link=Path.Combine(desktop,"Drafts Workspace.lnk");
            dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            if(File.Exists(link)) {
                dynamic current=shell.CreateShortcut(link);
                if(!String.Equals(Path.GetFileName((string)current.TargetPath),"Drafts.exe",StringComparison.OrdinalIgnoreCase))
                    link=Path.Combine(desktop,"Drafts Workspace "+Guid.NewGuid().ToString("N").Substring(0,6)+".lnk");
            }
            dynamic shortcut=shell.CreateShortcut(link);
            shortcut.TargetPath=exe;
            shortcut.Arguments="";
            shortcut.WorkingDirectory=folder;
            shortcut.IconLocation=Path.Combine(folder,"resources","app","assets","drafts.ico")+",0";
            shortcut.Description="Open Drafts";
            shortcut.Save();
            if(!File.Exists(link))throw new IOException("Could not save your desktop shortcut.");
            target=folder;
            line.Text="Drafts is ready. Open it here or use the shortcut on your desktop.";
            action.Text="Open Drafts";
        } catch(Exception ex) {
            line.Text="Setup stopped. "+ex.Message;
            action.Text="Retry";
        } finally {running=false;action.Enabled=true;bar.Visible=false;}
    }
}
