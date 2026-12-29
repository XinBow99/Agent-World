package com.xinbow99.brutalist.worldgen;

import net.minecraft.core.Direction;
import net.minecraft.world.level.block.state.BlockState;

/**
 * 裝置物：廣場正中央那一座巨大構造。
 *
 * <h2>它們不是建築</h2>
 * <p>建築要能讀成建築——有樓層、有入口、有重量。裝置物**刻意不要**：它沒有尺度線索，
 * 所以走近之前不知道它多大，而那個誤判正是它存在的理由。整座城市都是可讀的量體時，
 * 玩家很快就停止看它們了。
 *
 * <p>平面尺寸由廣場給（見 {@link Precinct}），實際上永遠是三十三格見方；高度四十八到九十五。
 * 對旁邊那些兩三百格高的量體來說很小，對站在下面的人來說仍然是龐然大物。
 *
 * <h2>唯一的評價標準是「跟周遭區分」</h2>
 * <p>這座城市的字彙是正交的長方體、退縮、懸挑板、圓筒、方孔、水平窗帶、柱陣。裝置物一旦
 * 用到其中任何一樣，它就退回成一棟很小的建築。所以這裡刻意往城市**做不到**的方向走：
 * 四十五度的面（{@link #CRYSTAL}）、傾斜（{@link #LEAN}）、不對齊任何座標軸的環
 * （{@link #RINGS}）、正弦曲線（{@link #FINS}）。
 *
 * <h2>全部是靜態方法</h2>
 * <p>同一條線上每一跨都是不同的一座，如果做成物件就得**逐格配置**（區塊填充是逐格呼叫的），
 * 那個代價比幾何本身還貴。所以形狀完全由 {@code salt} 的雜湊決定，一個物件都不配。
 */
public final class Folly {

    /** 框中框：幾個逐漸縮小的方框排開，走進去是強迫透視的隧道。 */
    static final int FRAMES = 0;
    static final int CRYSTAL = 1;
    static final int FINS = 2;
    /** 漂浮的環：一到三個任意傾角的大環穿在一起。 */
    static final int RINGS = 3;
    static final int STACK = 4;
    static final int LEAN = 5;
    /** 通往空無的樓梯：繞著中心爬的螺旋坡道，頂上是一個什麼都沒有的平台。 */
    static final int STAIR = 6;
    private static final int KINDS = 7;

    /**
     * 三份固定的配方。
     *
     * <p>不像建築那樣逐座擲，是因為擲一份 {@link Masonry.Palette} 要配一個物件，
     * 而這裡是最內層迴圈。三份夠讓相鄰的兩座不一樣，而那是唯一的目的。
     */
    private static final Masonry.Palette[] PALETTES = {
            new Masonry.Palette(Masonry.STONE, Masonry.ANDESITE, Masonry.DEEPSLATE, 0.64f, 0.88f, 5, 0x51F3A20D),
            new Masonry.Palette(Masonry.ANDESITE, Masonry.STONE, Masonry.TUFF, 0.60f, 0.86f, 6, 0x1D7C4E11),
            new Masonry.Palette(Masonry.DEEPSLATE, Masonry.TUFF, Masonry.COBBLE, 0.66f, 0.90f, 7, 0x3A9F0C57),
    };

    private Folly() {
    }

    static int kind(int salt) {
        return Math.floorMod(Masonry.hash(salt, 0x7F1D, 0x2C93), KINDS);
    }

    /**
     * 這一座有多高。
     *
     * <p>寬度被走廊淨空鎖死在二十一格，所以**高度是唯一能給它份量的維度**。訂在
     * 四十五到一百一十格：旁邊的量體是它的三倍，但走到腳下抬頭還是看不到頂。
     */
    static int height(int salt) {
        int roll = Math.floorMod(Masonry.hash(salt, 0x11A7, 0x6E05), 66);
        return switch (kind(salt)) {
            // 斜柱拉高就看不出是斜的
            case LEAN -> 28 + roll % 16;
            // 樓梯要爬得完：一百格高的螺旋坡道走到一半就會想跳下去
            case STAIR -> 40 + roll % 40;
            default -> 45 + roll;
        };
    }

    private static Masonry.Palette palette(int salt) {
        return PALETTES[Math.floorMod(Masonry.hash(salt, 0x4C31, 0x9B72), PALETTES.length)];
    }

    /**
     * 這一格是什麼，{@code null} ＝ 空氣。
     *
     * @param dt    離這座裝置物中心的沿線距離
     * @param o     離中心線的橫向距離
     * @param h     離地面幾格
     * @param reach 可用的半寬（走廊淨空）
     */
    static BlockState at(int dt, int o, int h, int reach, int height, int salt,
                         int wx, int wy, int wz) {
        return at(dt, o, h, reach, height, salt, palette(salt), wx, wy, wz);
    }

    /**
     * 指定石材的版本。
     *
     * <p>{@link Precinct} 的雕像要用**那一格自己的**配方，而不是裝置物那三份固定的——
     * 廣場跟它周圍的樓是同一批混凝土澆的，雕像也該是。
     */
    static BlockState at(int dt, int o, int h, int reach, int height, int salt,
                         Masonry.Palette palette, int wx, int wy, int wz) {
        if (h < 0 || h > height) return null;
        if (Math.abs(dt) > reach || Math.abs(o) > reach) return null;

        int kind = kind(salt);
        int ops = Math.floorMod(Masonry.hash(salt, 0x2B5D, 0x71C3), 1 << 16);

        // ---- 架空：整座抬到幾根細腿上，底下走得進去
        int legs = (ops & 3) == 0 && kind != STAIR && kind != RINGS ? 6 + ((ops >>> 2) & 7) : 0;
        if (legs > 0) {
            if (h < legs) {
                int foot = Math.max(2, reach / 4);
                boolean onLeg = Math.abs(Math.abs(dt) - (reach - foot - 1)) <= 1
                        && Math.abs(Math.abs(o) - (reach - foot - 1)) <= 1;
                return onLeg ? palette.at(wx, wy, wz) : null;
            }
            h -= legs;
            height -= legs;
        }

        boolean solid;
        // ---- 剖切：一刀切開，上半往旁邊挪、往上抬。切面是整數斜率，所以在方塊裡是
        //      乾淨的階梯；圓弧那種切法只會得到一圈鋸齒
        if ((ops >>> 5 & 3) == 0 && kind != STAIR && kind != RINGS) {
            int slip = 3 + ((ops >>> 7) & 3);
            int side = 1 + ((ops >>> 9) & 3);
            int slope = ((ops >>> 11) & 3) - 1;
            int cut = height * (30 + ((ops >>> 13) & 7) * 5) / 100;
            solid = (shape(kind, dt, o, h, reach, height, salt) && h < cut + slope * o)
                    || (shape(kind, dt - side, o, h - slip, reach, height, salt)
                        && h - slip >= cut + slope * o);
        } else {
            solid = shape(kind, dt, o, h, reach, height, salt);
        }

        // ---- 開槽：每隔一段挖一道通槽，光會穿過去。樓梯不開，開了就斷了
        if (solid && (ops >>> 4 & 1) == 0 && kind != STAIR && kind != RINGS) {
            int period = 9 + ((ops >>> 6) & 7);
            if (Math.floorMod(h + (ops & 7), period) < 2) solid = false;
        }

        if (!solid) return null;
        // 樓梯的踏面要是樓梯方塊，不然爬不上去（原版自動跨步只有 0.6 格）
        if (kind == STAIR) {
            Direction facing = tread(dt, o, h, reach, height);
            if (facing != null) return Masonry.stairs(palette.at(wx, wy, wz), facing);
        }
        return palette.at(wx, wy, wz);
    }

    private static boolean shape(int kind, int dt, int o, int h, int reach, int height, int salt) {
        if (h < 0 || h > height) return false;
        return switch (kind) {
            case FRAMES -> frames(dt, o, h, reach, height, salt);
            case CRYSTAL -> crystal(dt, o, h, reach, height, salt);
            case FINS -> fins(dt, o, h, reach, height, salt);
            case RINGS -> rings(dt, o, h, reach, height, salt);
            case STACK -> stack(dt, o, h, reach, height, salt);
            case STAIR -> stair(dt, o, h, reach, height);
            default -> lean(dt, o, h, reach, height);
        };
    }

    /**
     * 框中框：三到五個逐漸縮小的方框沿著一個軸排開。
     *
     * <p>它取代了原本的「門」。門只是兩根腳加一根樑，走過去就走過去了；框中框走進去是
     * 一條強迫透視的隧道，而且**它框住的是背後剛好有什麼**——同一座裝置物，背後是塔、
     * 是高架、還是空的天空，看起來就是三件不同的作品。這種變化不是參數給的，
     * 是它跟周圍的關係給的。
     *
     * <p>框做成「П」形而不是封閉的圈：封閉的圈底下有一條橫木，人就走不過去了。
     */
    private static boolean frames(int dt, int o, int h, int reach, int height, int salt) {
        int n = 3 + Math.floorMod(Masonry.hash(salt, 0x4F21, 0x1B0D), 3);
        int pitch = Math.max(3, reach * 2 / n);
        int i = Math.floorDiv(dt + reach, pitch);
        if (i < 0 || i >= n) return false;

        int centre = -reach + i * pitch + pitch / 2;
        if (Math.abs(dt - centre) > 1) return false;                 // 每一框兩格厚

        int w = reach - 1 - i * (reach - 3) / Math.max(1, n);        // 一框比一框小
        int top = height - i * height / (n + 2);
        if (w < 2 || Math.abs(o) > w || h > top) return false;

        // 中間掏空的部分一路通到地面，所以是「П」不是「口」
        return !(Math.abs(o) <= w - 3 && h <= top - 3);
    }

    /**
     * 漂浮的環：一到三個大環，各自有任意傾角，穿在一起。
     *
     * <h3>傾角是全部的內容</h3>
     * <p>一個垂直於世界座標軸的正圓，在這座城市裡讀起來是「一個開在牆上的洞」——`PERFORATED`
     * 已經在講那句話了。環要成立的唯一條件是它**不對齊任何一個軸**：這裡的傾角刻意
     * 落在二十五到八十度之間，所以法線永遠不是 ±X／±Y／±Z，那個歪斜是它跟整座城市之間
     * 唯一、也是最強的差別。
     *
     * <h3>它是浮的</h3>
     * <p>不落地、不靠柱子撐。城市裡每一塊都穩穩坐在自己的基座上，而這一種要說的正是反面。
     *
     * <h3>幾何</h3>
     * <p>環面（torus）的判斷是閉合式的：把點分解成沿法線的分量 {@code a} 與平面內的分量，
     * 平面內離環心線的距離減掉大半徑，兩者的平方和小於管徑就在環裡。不必逼近、不必取樣。
     *
     * <h3>各環各自站各自的位置</h3>
     * <p>第一版讓幾個環共用一個心，理由是「這樣必定相交，連通性由擺放規則保證」。那個理由
     * 在這裡是多餘的——整組本來就是浮的，沒有一塊接到地面，連不連通根本不影響什麼；
     * 而共用一個心的代價很重：三個法線不同的環套在同一顆球上，聯集起來就是一層球殼，
     * 遠看是一坨東西擠在一起，環全部消失了。
     *
     * <p>改成各環在裝置物的體積內**各自落位**：水平偏移最多三分之一的可用半徑，垂直則
     * 在整個高度裡跑。半徑吃掉偏移之後剩下的全部空間，所以環反而比原來大——它們不必再
     * 為了互相咬住而縮在中間。
     */
    private static boolean rings(int dt, int o, int h, int reach, int height, int salt) {
        int n = 1 + Math.floorMod(Masonry.hash(salt, 0x2E11, 0x5C7), 3);

        for (int i = 0; i < n; i++) {
            int k = Masonry.hash(salt, 0x3F22 + i * 131, i);
            int tube = 2 + Math.floorMod(k, 3);

            double theta = Math.toRadians(25 + Math.floorMod(k >>> 8, 56));
            double phi = Math.toRadians(Math.floorMod(k >>> 16, 360));
            double nu = Math.sin(theta) * Math.cos(phi);
            double nh = Math.cos(theta);
            double nv = Math.sin(theta) * Math.sin(phi);

            // 半徑由**每一軸的真實投影**反推，不是用「半徑 + 管徑 ≤ 淨空」這種保守的球包絡。
            //
            // 一個半徑 R、法線 n 的圓，在某一軸上的半寬是 R·√(1−n_軸²)——環是斜的，所以它
            // 幾乎側對著的那一軸只吃掉很少的寬度。用球包絡算的話等於假設環在每個方向都跟
            // 直徑一樣寬，那會把環硬壓成走廊淨空的大小；用真正的投影算，同一個淨空裡可以
            // 站進一個直徑兩倍大的環，而且一格都不會被切到
            double eu = Math.sqrt(Math.max(0.05, 1 - nu * nu));
            double ev = Math.sqrt(Math.max(0.05, 1 - nv * nv));
            double eh = Math.sqrt(Math.max(0.05, 1 - nh * nh));

            int drift = Math.max(1, (reach - tube) / 4);
            int ou = Math.floorMod(k >>> 5, 2 * drift + 1) - drift;
            int ov = Math.floorMod(k >>> 11, 2 * drift + 1) - drift;

            double capU = (reach - Math.abs(ou) - tube) / eu;
            double capV = (reach - Math.abs(ov) - tube) / ev;
            double capH = (height / 2.0 - tube - 1) / eh;
            // 絕對上限：再大就不是這一格的東西了
            double cap = Math.min(Math.min(capU, capV), Math.min(capH, reach * 2.0));
            int major = Math.max(4, (int) (cap * (80 + Math.floorMod(k >>> 3, 21)) / 100));

            int ehv = (int) Math.ceil(major * eh) + tube + 1;
            int free = Math.max(0, height / 2 - ehv);
            int oh = free == 0 ? 0 : Math.floorMod(k >>> 19, 2 * free + 1) - free;
            int cy = height / 2 + oh;

            double pu = dt - ou;
            double pv = o - ov;
            double ph = h - cy;

            double along = pu * nu + ph * nh + pv * nv;
            double qu = pu - along * nu;
            double qh = ph - along * nh;
            double qv = pv - along * nv;
            double flat = Math.sqrt(qu * qu + qh * qh + qv * qv) - major;
            if (flat * flat + along * along <= (double) tube * tube) return true;
        }
        return false;
    }

    /**
     * 通往空無的樓梯：繞著中心爬的螺旋坡道，頂上一個什麼都沒有的平台。
     *
     * <p>這是唯一一種玩家**能互動**的裝置物——爬得上去，站在上面看整個廣場。
     * 其他幾種都只能繞著看，而「可以上去」會讓一座裝置物從佈景變成目的地。
     *
     * <p>坡道是方形的螺旋：沿著外環走一圈爬八個邊長。踏面用樓梯方塊，
     * 底下留三格厚的緞帶當支撐，所以它看起來是一條纏上去的帶子，不是一階一階的積木。
     */
    private static boolean stair(int dt, int o, int h, int reach, int height) {
        int r = Math.max(4, reach - 2);
        int core = Math.max(2, r / 3);
        int ring = Math.max(Math.abs(dt), Math.abs(o));

        if (h >= height - 1) return ring <= r;                       // 頂上的平台
        if (ring <= core) return h < height - 1;                     // 中央的核
        if (ring != r) return false;

        int p = perimeter(dt, o, r);
        return Math.floorMod(h - p, 8 * r) < 3;                      // 三格厚的緞帶
    }

    /** 外環上某一點沿著環走了多遠。四個邊接起來就是一圈。 */
    private static int perimeter(int dt, int o, int r) {
        if (dt == r) return o + r;
        if (o == r) return 2 * r + (r - dt);
        if (dt == -r) return 4 * r + (r - o);
        return 6 * r + (dt + r);
    }

    /**
     * 這一格是不是踏面，是的話面朝哪。
     *
     * <p>{@code FACING} 是**往上走的方向**，也就是沿著環前進的方向：
     * 東側往南走、北側往西走、西側往北走、南側往東走。
     */
    private static Direction tread(int dt, int o, int h, int reach, int height) {
        int r = Math.max(4, reach - 2);
        if (h >= height - 1 || Math.max(Math.abs(dt), Math.abs(o)) != r) return null;
        // 緞帶是三格厚的，踏面在**最上面**那一格。標成最下面那一格的話，
        // 玩家踩到的是整塊方塊，每走一步就要跳一次
        if (Math.floorMod(h - perimeter(dt, o, r), 8 * r) != 2) return null;
        if (dt == r) return Direction.SOUTH;
        if (o == r) return Direction.WEST;
        if (dt == -r) return Direction.NORTH;
        return Direction.EAST;
    }

    /**
     * 一叢晶體：兩到五顆互相咬住的多面體，一顆比一顆小，往上長。
     *
     * <h3>為什麼是四十五度</h3>
     * <p>這座城市裡除了組合體那幾道很緩的切面之外，**沒有任何斜面**。四十五度的面因此是
     * 裝置物最強的差異化工具——它一眼就不是這裡的東西。所以這一種不但保留八面體，
     * 還讓每一顆可以在平面上再轉四十五度（整數運算，見 {@link #shard}）。
     *
     * <h3>原本那根柱子拿掉了</h3>
     * <p>舊版是一顆八面體舉在 5×5 的細柱上。柱子是城市的字彙（架空層、大棚、橋墩全是柱），
     * 一放上去整座就被拉回建築那一邊。現在整叢直接從地面長出來。
     *
     * <h3>連通性</h3>
     * <p>下一顆的中心**落在前一顆裡面**。凸體必定含著自己的中心，所以兩顆一定相交——
     * 連通是包含判斷直接給的，不是調參數換來的。
     */
    private static boolean crystal(int dt, int o, int h, int reach, int height, int salt) {
        int n = 2 + Math.floorMod(Masonry.hash(salt, 0x6A31, 0x14D), 4);
        int r = Math.max(4, reach - 2);

        int au = r * 45 / 100 + Math.floorMod(Masonry.hash(salt, 0x1A05, 0), r / 4 + 1);
        int av = Math.max(3, au * (60 + Math.floorMod(Masonry.hash(salt, 0x2A05, 0), 70)) / 100);
        int ah = Math.max(4, au * (80 + Math.floorMod(Masonry.hash(salt, 0x3A05, 0), 140)) / 100);
        int cu = 0;
        int cv = 0;
        int ch = ah;                                   // 最底下那顆剛好坐在地上
        int cut = 105 + Math.floorMod(Masonry.hash(salt, 0x4A05, 0), 45);
        boolean turn = (Masonry.hash(salt, 0x5A05, 0) & 1) == 0;

        for (int i = 0; i < n; i++) {
            if (shard(dt - cu, o - cv, h - ch, au, av, ah, cut, turn)) return true;

            int k = Masonry.hash(salt, 0x7C05 + i * 131, i);

            // 下一顆長在前一顆的**邊上**：沿一個主軸推到七成半徑，另外兩軸只偏一點。
            // 三軸的正規化位移加起來最多 0.94，仍然小於 cut/100（至少 1.05），
            // 所以中心一定還在前一顆裡面——連通性沒有被換掉，只是把它用到底。
            // 原本三軸各推三成，下一顆整個埋在前一顆裡，整叢讀起來只有一顆
            int far = 55 + Math.floorMod(k, 16);
            int off1 = Math.floorMod(k >>> 5, 25) - 12;
            int off2 = Math.floorMod(k >>> 10, 25) - 12;
            int sign = ((k >>> 15) & 1) == 0 ? 1 : -1;
            int axis = Math.floorMod(k >>> 16, 5);           // 五分之二往上：晶體是往上長的
            if (axis <= 1) {
                ch += ah * far / 100;
                cu += au * off1 / 100;
                cv += av * off2 / 100;
            } else if (axis <= 3) {
                cu += au * far * sign / 100;
                ch += ah * off1 / 100;
                cv += av * off2 / 100;
            } else {
                cv += av * far * sign / 100;
                ch += ah * off1 / 100;
                cu += au * off2 / 100;
            }

            au = Math.max(2, au * (62 + Math.floorMod(k >>> 19, 33)) / 100);
            av = Math.max(2, av * (62 + Math.floorMod(k >>> 22, 33)) / 100);
            ah = Math.max(3, ah * (62 + Math.floorMod(k >>> 25, 33)) / 100);
            // 上限收到 150：再大就整顆變成長方體，而長方體是這座城市的字彙
            cut = 105 + Math.floorMod(k >>> 28, 45);
            turn = ((k >>> 31) & 1) == 0;
        }
        return false;
    }

    /**
     * 一顆晶體：八面體與長方體的**交集**。
     *
     * <p>純八面體全是四十五度的尖，純長方體是城市的字彙；兩者一交就落在截角八面體那一族——
     * 斜面被方的面切掉一角，那正是礦物長出來的樣子。{@code cut} 從 105 到 175 掃過整族：
     * 小的接近尖銳的八面體，大的接近方塊。
     *
     * <p>八面體的判斷寫成交叉相乘的整數式，不碰浮點：斜面必須在區塊邊界兩側算出
     * 完全一致的結果。
     *
     * <p>{@code turn} 是平面上轉四十五度：{@code (u,v)} 換成 {@code (u+v, u−v)}。
     * 這個變換把長度放大根號二倍，所以半徑要乘 7/5 補回去。
     */
    private static boolean shard(int du, int dv, int dh, int au, int av, int ah,
                                 int cut, boolean turn) {
        if (turn) {
            int t = du + dv;
            dv = du - dv;
            du = t;
            au = au * 7 / 5;
            av = av * 7 / 5;
        }
        int pu = Math.abs(du);
        int pv = Math.abs(dv);
        int ph = Math.abs(dh);
        if (pu > au || pv > av || ph > ah) return false;
        return pu * av * ah + pv * au * ah + ph * au * av <= au * av * ah * cut / 100;
    }

    /**
     * 一排厚板，高度沿著兩道正弦波起伏。
     *
     * <p>原本每一片的高度是**各自擲**的，所以那排板子的天際線是白雜訊——相鄰兩片可以差掉
     * 半座高。這份程式碼已經解過這個問題兩次（高架的節點高度、廣場邊界的侵蝕），
     * 兩次的答案都是「相鄰的要相關」。
     *
     * <p>這裡用兩道週期不同的正弦相疊：單一正弦是一條規規矩矩的波，兩道會拍出不重複的
     * 起伏，而它仍然是連續的。正弦也剛好是這座城市完全沒有的曲線——每一樣東西都是
     * 直線與階梯，一道波因此讀得出是「有人設計的」。
     */
    private static boolean fins(int dt, int o, int h, int reach, int height, int salt) {
        int gap = 4 + Math.floorMod(Masonry.hash(salt, 0x3311, 0), 3);
        if (Math.floorMod(dt, gap) >= 2) return false;
        if (Math.abs(o) > reach - 2) return false;

        int index = Math.floorDiv(dt, gap);
        double slow = Math.PI * 2 * index / (3 + Math.floorMod(Masonry.hash(salt, 0x4422, 0), 4));
        double fast = Math.PI * 2 * index / (6 + Math.floorMod(Masonry.hash(salt, 0x5533, 0), 7));
        double phase = Math.floorMod(Masonry.hash(salt, 0x6644, 0), 628) / 100.0;
        double wave = Math.sin(slow + phase) * 0.66 + Math.sin(fast) * 0.34;
        int top = height * (55 + (int) Math.round(wave * 42)) / 100;
        return h <= top;
    }

    /**
     * 一疊互相錯開的板。
     *
     * <h3>位移是累加的，不是逐層各自擲的</h3>
     * <p>舊版每層的位移是獨立的 ±4，所以整疊只是在中心附近抖動——而且 ±4 這個上限不是
     * 隨便訂的，它是「相鄰兩層還要重疊」的界線。改成**逐層累加**：每一層相對前一層最多
     * 走 {@code shortSide - 1} 格，於是相鄰兩層必定重疊（整疊必連通），但位移可以一路
     * 飄出去，整疊會歪成一座快要倒的塔。這是用擺放規則買連通性，不是用參數換。
     *
     * <h3>四種轉角而不是兩種</h3>
     * <p>原本嚴格地 0°／90° 交替，節奏太死。改成每層獨立取 0°／45°／90°／135°，
     * 而四十五度那兩個順便把城市裡沒有的斜線帶進來。
     */
    private static boolean stack(int dt, int o, int h, int reach, int height, int salt) {
        int slab = Math.max(4, height / (7 + Math.floorMod(Masonry.hash(salt, 0x2211, 0), 6)));
        int layer = h / slab;
        int longSide = reach - 1;
        int shortSide = Math.max(3, reach / 3);

        int step = Math.max(1, shortSide - 1);
        int lim = Math.max(1, reach - shortSide - 1);
        int ou = 0;
        int ov = 0;
        for (int i = 1; i <= layer; i++) {
            int k = Masonry.hash(i, salt, 0x77C1);
            ou += Math.floorMod(k, 2 * step + 1) - step;
            ov += Math.floorMod(k >>> 8, 2 * step + 1) - step;
        }
        // 夾住是為了不衝出走廊淨空。夾住不會破壞連通性——夾函數是一階利普希茨的，
        // 相鄰兩層的差只會變小不會變大
        ou = Math.clamp(ou, -lim, lim);
        ov = Math.clamp(ov, -lim, lim);

        int du = dt - ou;
        int dv = o - ov;
        int a = longSide;
        int b = shortSide;
        int turn = Math.floorMod(Masonry.hash(layer, salt, 0x5A5A), 4);
        if ((turn & 1) == 1) {
            int t = du + dv;
            dv = du - dv;
            du = t;
            a = a * 7 / 5;
            b = b * 7 / 5;
        }
        if ((turn & 2) == 2) {
            int t = du;
            du = dv;
            dv = t;
        }
        return Math.abs(du) <= a && Math.abs(dv) <= b;
    }

    /** 一根斜插在地上的方碑。往一個方向倒，倒到快要撐不住的角度。 */
    private static boolean lean(int dt, int o, int h, int reach, int height) {
        int drift = h * (reach - 3) / Math.max(1, height);
        int thick = Math.max(3, reach / 3);
        return Math.abs(dt - drift) <= thick && Math.abs(o) <= thick;
    }
}
