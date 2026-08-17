import 'package:flutter/material.dart';
import 'package:journeyman_jobs/design_system/app_theme.dart';
import 'dart:math' as math;

/// A subtle, high-end "Electric Atmosphere" background.
///
/// Features:
/// - Determines Light/Dark mode from context.
/// - Dark Mode: Deep Navy base with screen-blended gradients.
/// - Light Mode: Off-white base with multiply-blended gradients for contrast.
/// - Slow-moving, breathable radial gradients (Copper & Cyan).
/// - No distracting lines or fast movement.
/// - Extremely low opacity for a "high-voltage air" feel.
class UltraModernBackground extends StatefulWidget {
  final double opacity;
  final Widget? child;
  final Duration animationDuration;

  const UltraModernBackground({
    super.key,
    this.opacity = 0.35, // Controls the intensity of the atmosphere
    this.child,
    this.animationDuration = const Duration(seconds: 20),
  });

  @override
  State<UltraModernBackground> createState() => _UltraModernBackgroundState();
}

class _UltraModernBackgroundState extends State<UltraModernBackground>
    with SingleTickerProviderStateMixin {
  late AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: widget.animationDuration,
    )..repeat(reverse: true);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    // Define Base Colors based on Theme
    final baseColor = isDark
        ? const Color(0xFF1A202C) // AppTheme.primaryNavy
        : AppTheme.offWhite;

    final overlayColors = isDark
        // Dark Mode: Deep Navy -> Darker Navy
        ? [
            const Color(0xFF151922),
            const Color(0xFF1A202C),
            const Color(0xFF151922),
          ]
        // Light Mode: White -> OffWhite (Subtle depth)
        : [
            Colors.white,
            AppTheme.offWhite,
            Colors.white,
          ];

    return Stack(
      children: [
        // 1. Solid Base
        Container(
          color: baseColor,
        ),

        // 2. Gradient Overlay for Depth
        Container(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: overlayColors,
            ),
          ),
        ),

        // 3. The "Electric Atmosphere" - Slow moving gradients
        RepaintBoundary(
          child: AnimatedBuilder(
            animation: _controller,
            builder: (context, child) {
              return CustomPaint(
                painter: _AtmospherePainter(
                  animationValue: _controller.value,
                  opacity: widget.opacity,
                  isDark: isDark,
                ),
                child: Container(),
              );
            },
          ),
        ),

        // 4. Content
        if (widget.child != null) widget.child!,
      ],
    );
  }
}

class _AtmospherePainter extends CustomPainter {
  final double animationValue;
  final double opacity;
  final bool isDark;

  _AtmospherePainter({
    required this.animationValue,
    required this.opacity,
    required this.isDark,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;

    // Movement calculations (Sine waves for organic breathing)
    final wave1 = math.sin(animationValue * math.pi);
    final wave2 = math.cos(animationValue * math.pi);

    // Adjust blend mode & alpha for visibility
    // Dark Mode: Screen blend (adds light)
    // Light Mode: Multiply blend (adds darkness/color) or SrcOver
    final blendMode = isDark ? BlendMode.screen : BlendMode.multiply;

    // In Light Mode, we might need slightly stronger/different alpha to show up on white
    // or keep it subtle.
    final effectiveOpacity = isDark ? opacity : (opacity * 0.5);

    // 1. Warm Glow (Copper) - Drifts Top Left -> Center
    final paint1 = Paint()
      ..blendMode = blendMode
      ..shader = RadialGradient(
        colors: [
          AppTheme.accentCopper.withValues(alpha: 0.15 * effectiveOpacity),
          AppTheme.accentCopper.withValues(alpha: 0.0),
        ],
        stops: const [0.0, 1.0],
      ).createShader(
        Rect.fromCircle(
          center: Offset(
            size.width * 0.2 + (wave1 * 50),
            size.height * 0.3 + (wave2 * 30),
          ),
          radius: size.width * 0.6 + (wave1 * 20),
        ),
      );

    canvas.drawRect(rect, paint1);

    // 2. Cool Glow (Electric Cyan or standard Blue/Teal) - Drifts Bottom Right -> Center
    // Using a Color that matches the theme's info color or specific Electric Cyan
    const electricCyan = Color(0xFF00D4FF);

    final paint2 = Paint()
      ..blendMode = blendMode
      ..shader = RadialGradient(
        colors: [
          electricCyan.withValues(alpha: 0.12 * effectiveOpacity),
          electricCyan.withValues(alpha: 0.0),
        ],
        stops: const [0.0, 1.0],
      ).createShader(
        Rect.fromCircle(
          center: Offset(
            size.width * 0.8 - (wave1 * 40),
            size.height * 0.7 - (wave2 * 60),
          ),
          radius: size.width * 0.7 + (wave2 * 30),
        ),
      );

    canvas.drawRect(rect, paint2);
  }

  @override
  bool shouldRepaint(_AtmospherePainter oldDelegate) {
    return oldDelegate.animationValue != animationValue ||
        oldDelegate.opacity != opacity ||
        oldDelegate.isDark != isDark;
  }
}
