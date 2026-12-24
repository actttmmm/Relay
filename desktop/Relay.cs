using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using System.Diagnostics;
using System.Drawing;
using System.Windows.Forms;
using System.Reflection;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Relay")]
[assembly: AssemblyProduct("Relay")]
[assembly: AssemblyDescription("Relay Desktop")]
[assembly: AssemblyVersion("1.3.0.0")]
[assembly: AssemblyFileVersion("1.3.0.0")]

sealed class RelayWindow : Form {
    static readonly string home=AppDomain.CurrentDomain.BaseDirectory;
    static readonly bool packaged=File.Exists(Path.Combine(home,"resources","server.mjs"));
    static readonly string root=packaged?Path.Combine(home,"resources"):Path.GetFullPath(Path.Combine(home,@"..\.."));
    static readonly string profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Relay");
    static readonly string port=(Environment.GetEnvironmentVariable("RELAY_PORT")??"32741");
    static readonly Uri origin=new Uri("http://127.0.0.1:"+Int32.Parse(port)+"/");
    static readonly string lang=ReadLang();
    static readonly bool zh=lang=="zh-CN";
    readonly HttpClient client=new HttpClient(new HttpClientHandler{UseProxy=false,AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(2)};
    readonly WebView2 web=new WebView2{Dock=DockStyle.Fill,Visible=false};
    readonly Label message=new Label{Dock=DockStyle.Fill,Text=zh?"Relay   ·   正在启动本机工作台…":"Relay   ·   Starting local workbench...",TextAlign=ContentAlignment.MiddleCenter,ForeColor=Color.RoyalBlue};
    readonly NotifyIcon tray=new NotifyIcon();
    readonly bool smoke;
    bool quitting,ready;
    readonly EventWaitHandle activation;
    readonly System.Windows.Forms.Timer poll=new System.Windows.Forms.Timer{Interval=300};

    static string ReadLang() {
        var envLang=Environment.GetEnvironmentVariable("RELAY_LANG");
        if(!string.IsNullOrEmpty(envLang))return envLang.Trim()=="zh-CN"?"zh-CN":"en";
        var dataDir=Environment.GetEnvironmentVariable("RELAY_DATA")??(packaged?Path.Combine(profile,"Data"):Path.Combine(root,".data"));
        var langFile=Path.Combine(dataDir,"lang.txt");
        try{if(File.Exists(langFile) && File.ReadAllText(langFile).Trim()=="zh-CN")return "zh-CN";}catch{}
        return "en";
    }

    [STAThread] static int Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool smoke=Array.IndexOf(args,"--smoke")>=0,created;
        string key=@"Local\RelayWindow_"+port+(smoke?"_test":"");
        using(var evt=new EventWaitHandle(false,EventResetMode.AutoReset,key,out created)){
            if(!created){evt.Set();return 0;}
            using(var app=new RelayWindow(evt,smoke))Application.Run(app);
        }
        return Environment.ExitCode;
    }
    RelayWindow(EventWaitHandle evt,bool check) {
        smoke=check;activation=evt;
        Text=zh?"Relay · 智能体工作台":"Relay · Agent Workbench";Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Font=new Font(zh?"Microsoft YaHei UI":"Segoe UI",11);BackColor=Color.White;
        StartPosition=FormStartPosition.CenterScreen;
        MinimumSize=new Size(820,580);
        var bounds=Screen.PrimaryScreen.WorkingArea;
        Size=new Size(Math.Min(1540,bounds.Width-30),Math.Min(990,bounds.Height-32));
        if(smoke){Opacity=0;ShowInTaskbar=false;}
        Controls.Add(message);Controls.Add(web);
        tray.Icon=Icon;tray.Text=zh?"Relay · 双击打开工作台":"Relay · Double-click to open";
        tray.DoubleClick+=(s,e)=>Restore();
        var menu=new ContextMenuStrip();
        menu.Items.Add(zh?"打开 Relay":"Open Relay",null,(s,e)=>Restore());
        menu.Items.Add(zh?"重新加载界面":"Reload UI",null,(s,e)=>{Restore(); if(ready)web.Reload();});
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(zh?"退出 Relay":"Quit Relay",null,async(s,e)=>await Quit());
        tray.ContextMenuStrip=menu;
        poll.Tick+=(s,e)=>{if(activation.WaitOne(0))Restore();};
        poll.Start();
        FormClosing+=(s,e)=>{
            if(e.CloseReason==CloseReason.UserClosing && !smoke && !quitting && ready){
                e.Cancel=true;Hide();
            }
        };
        FormClosed+=(s,e)=>{poll.Dispose();tray.Visible=false;tray.Dispose();client.Dispose();};
        Shown+=async(s,e)=>await Start();
    }
    void Restore(){
        Show(); if(WindowState==FormWindowState.Minimized) WindowState=FormWindowState.Normal;
        Activate(); BringToFront();
    }
    async Task Quit(){
        try{
            var req=new HttpRequestMessage(HttpMethod.Post,new Uri(origin,"action"));
            req.Headers.Add("x-relay","1");
            req.Content=new StringContent("{\"op\":\"quitIdle\"}",System.Text.Encoding.UTF8,"application/json");
            if(!(await client.SendAsync(req)).IsSuccessStatusCode){
                Restore();MessageBox.Show(this,zh?"请先处理运行中的任务、审批或队列，再退出。":"Finish running tasks, pending approvals, or queued prompts before quitting.","Relay");return;
            }
        }catch(HttpRequestException){}catch(TaskCanceledException){return;}
        quitting=true;Close();
    }
    async Task<bool> Connected(){
        try{
            var r=await client.GetAsync(new Uri(origin,"desktop"));
            if(r.IsSuccessStatusCode && await r.Content.ReadAsStringAsync()=="Relay-Windows-1.3.0"+(packaged?"-portable":""))return true;
            throw new Exception(zh?"端口被其他服务或旧版 Relay 占用，请先退出旧版。":"Port "+port+" is in use by another service or an older Relay build. Exit it first.");
        }catch(HttpRequestException){return false;}catch(TaskCanceledException){return false;}
    }
    async Task Start(){
        try{
            if(!await Connected()){
                var proc=new ProcessStartInfo(packaged?Path.Combine(root,"node.exe"):"node.exe","start.mjs"){
                    WorkingDirectory=root, UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden
                };
                var env=proc.EnvironmentVariables;
                env["RELAY_NO_BROWSER"]="1";
                env.Remove("RELAY_HIDDEN_HOST");
                if(packaged){
                    env["RELAY_PACKAGED"]="1";
                    if(!env.ContainsKey("RELAY_DATA"))env["RELAY_DATA"]=Path.Combine(profile,"Data");
                    if(!env.ContainsKey("RELAY_OLLAMA_PORT"))env["RELAY_OLLAMA_PORT"]="11434";
                }
                using(var child=Process.Start(proc)){
                    for(int i=0;!await Connected();i++){
                        if(child.HasExited||i>=140)throw new Exception(zh?"本地服务未启动。请检查 Git、运行依赖和端口 "+port+"。":"Local service failed to start. Check Git, runtime dependencies, and port "+port+".");
                        await Task.Delay(300);
                    }
                }
            }
            var env2=await CoreWebView2Environment.CreateAsync(null,Path.Combine(profile,smoke?"Test-"+port:"WebView"));
            await web.EnsureCoreWebView2Async(env2);
            var core=web.CoreWebView2;
            core.Settings.AreHostObjectsAllowed=false;
            core.Settings.IsWebMessageEnabled=false;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.IsStatusBarEnabled=false;
            core.PermissionRequested+=(s,e)=>e.State=CoreWebView2PermissionState.Deny;
            core.NavigationStarting+=(s,e)=>{
                Uri dest;
                if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out dest) || dest.GetLeftPart(UriPartial.Authority)!=origin.GetLeftPart(UriPartial.Authority))e.Cancel=true;
            };
            core.NewWindowRequested+=(s,e)=>{
                e.Handled=true;
                Uri u;
                if(e.IsUserInitiated && Uri.TryCreate(e.Uri,UriKind.Absolute,out u) && (u.Scheme=="https"||u.Scheme=="http"))
                    Process.Start(new ProcessStartInfo(u.AbsoluteUri){UseShellExecute=true});
            };
            core.Navigate(origin.AbsoluteUri);
            for(int n=0;n<120;n++){
                await Task.Delay(200);
                if(await core.ExecuteScriptAsync("document.querySelectorAll('select[data-relay-mode] option, select[aria-label=\"Work Mode\"] option, select[aria-label=\"工作模式\"] option').length===5 && !!document.querySelector('.composer textarea')")=="true"){
                    ready=true;break;
                }
            }
            if(!ready)throw new Exception(zh?"工作台页面未完成加载。请检查前端构建。":"Workbench page did not finish loading. Check the frontend build.");
            if(smoke){quitting=true;Close();return;}
            message.Hide();web.Visible=true;tray.Visible=true;web.Focus();
        }catch(Exception ex){
            Environment.ExitCode=1;quitting=true;
            if(smoke){Console.OutputEncoding=System.Text.Encoding.UTF8;Console.Error.WriteLine(ex.ToString());}
            else MessageBox.Show(this,ex.Message,zh?"Relay 启动失败":"Relay Startup Failed",MessageBoxButtons.OK,MessageBoxIcon.Error);
            Close();
        }
    }
}
