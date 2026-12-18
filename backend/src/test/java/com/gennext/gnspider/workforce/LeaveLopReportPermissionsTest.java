package com.gennext.gnspider.workforce;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.web.server.ResponseStatusException;

class LeaveLopReportPermissionsTest {
    private WorkforceDataController controller;
    private JdbcTemplate jdbc;

    @BeforeEach
    void setUp() {
        jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForList(anyString(), any(Object[].class))).thenReturn(List.of());
        controller = new WorkforceDataController(jdbc);
    }

    @Test
    void allowsAllConfiguredReportRoles() {
        for (String role : List.of("ROLE_ADMIN", "ROLE_HR", "ROLE_MANAGER", "ROLE_TEAM_MANAGER", "ROLE_PROJECT_MANAGER")) {
            assertDoesNotThrow(() -> controller.leaveLopReport(authentication(role), null), role);
        }
    }

    @Test
    void rejectsRolesWithoutReportAccess() {
        assertThrows(ResponseStatusException.class,
                () -> controller.leaveLopReport(authentication("ROLE_EMPLOYEE"), null));
    }

    private UsernamePasswordAuthenticationToken authentication(String role) {
        return new UsernamePasswordAuthenticationToken("test-user", "ignored",
                List.of(new SimpleGrantedAuthority(role)));
    }
}
