package com.gennext.gnspider.config;

import com.gennext.gnspider.employee.EmployeeRepository;
import com.gennext.gnspider.auth.PortalUserDetails;
import java.util.Arrays;
import java.util.List;
import org.springframework.http.HttpMethod;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.access.hierarchicalroles.RoleHierarchy;
import org.springframework.security.access.hierarchicalroles.RoleHierarchyImpl;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
public class SecurityConfig {
    @Bean
    UserDetailsService userDetailsService(EmployeeRepository employees) {
        return employeeId -> employees.findById(employeeId)
                .map(PortalUserDetails::new)
                .orElseThrow(() -> new UsernameNotFoundException("Employee not found"));
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    DaoAuthenticationProvider authenticationProvider(UserDetailsService userDetailsService, PasswordEncoder passwordEncoder) {
        DaoAuthenticationProvider provider = new DaoAuthenticationProvider(userDetailsService);
        provider.setPasswordEncoder(passwordEncoder);
        return provider;
    }

    @Bean
    AuthenticationManager authenticationManager(AuthenticationConfiguration configuration) throws Exception {
        return configuration.getAuthenticationManager();
    }

    /** Admin has access to everything by default: every endpoint open to any role is open to ADMIN too. */
    @Bean
    static RoleHierarchy roleHierarchy() {
        return RoleHierarchyImpl.withDefaultRolePrefix()
                .role("ADMIN").implies("HR", "MANAGER", "TEAM_MANAGER", "PROJECT_MANAGER", "EMPLOYEE")
                .build();
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, DaoAuthenticationProvider authenticationProvider) throws Exception {
        http
                .csrf(csrf -> csrf.disable())
                .cors(Customizer.withDefaults())
                .authenticationProvider(authenticationProvider)
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/api/auth/login", "/api/auth/password-reset", "/api/auth/me", "/api/auth/logout", "/error").permitAll()
                        .requestMatchers("/api/employees").hasAnyRole("ADMIN", "HR", "MANAGER", "TEAM_MANAGER")
                        .requestMatchers("/api/employees/**").hasRole("ADMIN")
                        .requestMatchers("/api/employee-details/**").hasAnyRole("ADMIN", "HR", "MANAGER", "TEAM_MANAGER", "PROJECT_MANAGER", "EMPLOYEE")
                        .requestMatchers("/api/reporting-structure/**").hasAnyRole("ADMIN", "MANAGER", "TEAM_MANAGER", "PROJECT_MANAGER", "EMPLOYEE")
                        .requestMatchers("/api/employee-profile-change-requests/mine").hasRole("EMPLOYEE")
                        .requestMatchers("/api/employee-profile-change-requests", "/api/employee-profile-change-requests/**").hasAnyRole("ADMIN", "HR", "EMPLOYEE")
                        .requestMatchers("/api/projects/selectable").authenticated()
                        .requestMatchers("/api/projects/mine").authenticated()
                        .requestMatchers("/api/projects/assigned").hasAnyRole("ADMIN", "HR", "PROJECT_MANAGER", "MANAGER", "TEAM_MANAGER", "EMPLOYEE")
                        .requestMatchers("/api/projects/*/team").hasAnyRole("ADMIN", "PROJECT_MANAGER", "MANAGER", "TEAM_MANAGER")
                        .requestMatchers("/api/project-tasks/**").hasAnyRole("ADMIN", "HR", "MANAGER", "TEAM_MANAGER", "PROJECT_MANAGER", "EMPLOYEE")
                        .requestMatchers("/api/holidays/**").hasAnyRole("ADMIN", "HR", "MANAGER", "TEAM_MANAGER", "PROJECT_MANAGER", "EMPLOYEE")
                        .requestMatchers("/api/settings/**").hasRole("ADMIN")
                        .requestMatchers("/api/recruitment/**").hasAnyRole("ADMIN", "HR")
                        .requestMatchers("/api/pms/hr/**").hasAnyRole("ADMIN", "HR")
                        .requestMatchers(HttpMethod.GET, "/api/workforce/leave-lop-report").hasAnyRole("ADMIN", "HR", "MANAGER", "TEAM_MANAGER", "PROJECT_MANAGER")
                        .requestMatchers(HttpMethod.GET, "/api/workforce/leave-requests", "/api/workforce/leave-balances").hasAnyRole("ADMIN", "HR", "EMPLOYEE", "MANAGER", "TEAM_MANAGER")
                        .requestMatchers(HttpMethod.PUT, "/api/workforce/leave-balances/**").hasAnyRole("ADMIN", "HR")
                        .requestMatchers(HttpMethod.GET, "/api/workforce/wfh-requests").hasAnyRole("ADMIN", "HR", "EMPLOYEE", "MANAGER", "TEAM_MANAGER")
                        .requestMatchers(HttpMethod.PUT, "/api/workforce/leave-requests/*").hasAnyRole("ADMIN", "HR")
                        .requestMatchers(HttpMethod.DELETE, "/api/workforce/leave-requests/*").hasAnyRole("ADMIN", "HR")
                        .requestMatchers("/api/workforce/**").hasAnyRole("ADMIN", "HR", "MANAGER", "TEAM_MANAGER", "PROJECT_MANAGER", "EMPLOYEE")
                        .anyRequest().authenticated());
        return http.build();
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource(@Value("${app.cors.allowed-origin}") String origins) {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOrigins(Arrays.stream(origins.split(","))
                .map(String::trim).filter(origin -> !origin.isEmpty()).toList());
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("Content-Type", "Accept"));
        configuration.setAllowCredentials(true);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }
}
